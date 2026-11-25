const debug = require('debug')('great')
const { flatten } = require('ramda')
const pLimit = require('p-limit')
const action = require('../utils/createAction')
const createError = require('../utils/createError')

const createTransformAction = (
  { action: type, ...payload },
  data,
  { ident, project, id: gid, cid }
) => action(type, { ...payload, data }, { ident, project, gid, cid })

const makeErrorString = (results) =>
  results
    .map((result, index) =>
      result.status === 'ok' ? null : `[${index}]: ${result.error}`
    )
    .filter(Boolean)
    .join('\n')

const DATE_SUFFIXES = ['After', 'Since', 'Until', 'Before']

const addDeltaToDate = (date, delta) =>
  delta ? new Date(date.getTime() + delta) : date

const subtractMs = (date) => date && new Date(new Date(date).getTime() - 1)

const dateSetFromRetrieve = (retrieve) =>
  retrieve === 'updated' || retrieve === 'created' ? retrieve : undefined

// Accepts the `…Since` and `…Before` counterparts when `…After` or `…Until`
// is not set
const normalizeInputDates = (dateSet, payload) => ({
  after: payload[`${dateSet}After`] || subtractMs(payload[`${dateSet}Since`]),
  until: payload[`${dateSet}Until`] || subtractMs(payload[`${dateSet}Before`]),
})

const generateAfterDates = (dateSet, after, afterDelta) => {
  const adjustedAfter = addDeltaToDate(after, afterDelta)
  return {
    [`${dateSet}After`]: adjustedAfter,
    [`${dateSet}Since`]: addDeltaToDate(adjustedAfter, 1),
  }
}

const generateUntilDates = (dateSet, until, untilDelta) => {
  if (until === 'open') {
    return { [`${dateSet}Until`]: undefined }
  }
  const adjustedUntil = addDeltaToDate(
    until ? new Date(until) : new Date(),
    untilDelta
  )
  return {
    [`${dateSet}Until`]: adjustedUntil,
    [`${dateSet}Before`]: addDeltaToDate(adjustedUntil, 1),
  }
}

const generateDates = ({ dateSet, until, afterDelta, untilDelta }, after) => ({
  ...generateAfterDates(dateSet, after, afterDelta),
  ...generateUntilDates(dateSet, until, untilDelta),
})

// With the after date from meta, the until date is always now, unless `'open'`
const setDatesFromMeta =
  (dispatch, dates, metaKey, { ident, id: gid, cid }) =>
  async (params) => {
    const { status, data, error } = await dispatch(
      action(
        'GET_META',
        { service: params.service, metaKey, keys: 'lastSyncedAt' },
        { ident, gid, cid }
      )
    )

    if (status === 'ok' && data && data.meta && data.meta.lastSyncedAt) {
      return {
        ...params,
        ...generateDates(
          { ...dates, until: dates.until === 'open' ? 'open' : undefined },
          data.meta.lastSyncedAt
        ),
      }
    } else {
      debug(
        'SYNC: Could not get meta for service %s. Error: %s %s',
        params.service,
        status,
        error
      )
    }
    return params
  }

const generateParamsWithDates = async (
  params,
  dispatch,
  meta,
  dates,
  metaKey
) =>
  dates.after
    ? params.map((params) => ({
        ...params,
        ...generateDates(dates, new Date(dates.after)),
      }))
    : Promise.all(params.map(setDatesFromMeta(dispatch, dates, metaKey, meta)))

const paramsFromStringOrObject = (params) =>
  typeof params === 'string' ? { service: params } : params

const generateFromParams = async (payload, dateSet, meta, dispatch) => {
  const { from, afterDelta, untilDelta, metaKey } = payload
  const fromParams = [].concat(from).map(paramsFromStringOrObject)
  return dateSet
    ? generateParamsWithDates(
        fromParams,
        dispatch,
        meta,
        {
          dateSet,
          ...normalizeInputDates(dateSet, payload),
          afterDelta,
          untilDelta,
        },
        metaKey
      )
    : fromParams
}

const generateDoneParams = ({ from, type, done }) => {
  if (done) {
    return { service: from, type, ...done }
  }
  return null
}

const generateTransformParams = ({ transform }, { service, type }) => {
  if (Array.isArray(transform)) {
    return transform.map((trans) => ({ service, type, ...trans }))
  } else if (transform) {
    return [{ service, type, ...transform }]
  }
  return []
}

const pickDefinedDates = (params, dateSet) =>
  dateSet
    ? DATE_SUFFIXES.map((suffix) => `${dateSet}${suffix}`)
        .filter((key) => params[key] !== undefined)
        .reduce((dates, key) => ({ ...dates, [key]: params[key] }), {})
    : {}

// TODO: Dates from the first fromParams are always used on toParams. When
// the after date is fetched from meta on different services, the earliest
// should be used.
const generateToParams = ({ to, type }, fromParams, dateSet) => {
  const { updatedAfter, updatedUntil } = fromParams[0]
  return {
    ...(typeof to === 'string' ? { service: to } : to),
    type,
    ...pickDefinedDates(fromParams[0], dateSet),
    updatedAfter,
    updatedUntil,
  }
}

const filterDataOnDates = (data, dateField, after, until) =>
  Array.isArray(data) && data.length > 0 && (after || until)
    ? data.filter(isWithinDateWindow(dateField, after, until))
    : data

const isWithinDateWindow = (dateField, after, until) => (item) =>
  item.attributes[dateField] &&
  (!after || item.attributes[dateField] > after) &&
  (!until || item.attributes[dateField] <= until)

const getFromService =
  (
    dispatch,
    type,
    noFilter = false,
    dateSet = 'updated',
    { project, ident, id: gid, cid }
  ) =>
  async ({ action: fromAction = 'GET', ...fromParams }) => {
    const response = await dispatch(
      action(fromAction, { type, ...fromParams }, { project, ident, gid, cid })
    )
    if (response.status !== 'ok') {
      return createError(
        `Could not get items from service '${fromParams.service}'. Reason: ${response.status} ${response.error}`
      )
    }

    return {
      status: 'ok',
      data: noFilter
        ? response.data
        : filterDataOnDates(
            response.data,
            `${dateSet}At`,
            fromParams[`${dateSet}After`],
            fromParams[`${dateSet}Until`]
          ),
    }
  }

function isConfiguredWithMeta(serviceId, getService) {
  const service = getService(null, serviceId)
  return !!(service && service.meta)
}

const createSetMetas = (
  fromParams,
  lastSyncedAt,
  metaKey,
  { ident, id: gid, cid },
  dispatch,
  getService
) =>
  fromParams
    .reduce(
      (services, params) =>
        params.service &&
        !services.includes(params.service) &&
        isConfiguredWithMeta(params.service, getService)
          ? [...services, params.service]
          : services,
      []
    )
    .map((service) =>
      dispatch(
        action(
          'SET_META',
          { service, metaKey, meta: { lastSyncedAt } },
          { ident, gid, cid }
        )
      )
    )

const createSetActions = (
  toAction,
  data,
  toParams,
  { id: gid, cid, ...meta },
  useIndividualSet
) =>
  useIndividualSet
    ? data.map((item) =>
        action(toAction, { data: item, ...toParams }, { ...meta, gid, cid })
      )
    : [action(toAction, { data, ...toParams }, { ...meta, gid, cid })]

const createDoneAction = (
  data,
  { action: type = 'SET', ...params },
  { ident, project, id: gid, cid }
) => ({
  type,
  payload: { ...params, data },
  meta: { ident, project, gid, cid },
})

const isError = (response) =>
  !['ok', 'queued', 'noaction'].includes(response.status)

function getLastSyncedAt(
  fromParams,
  data,
  setLastSyncedAtFromData = false,
  untilDelta = 0,
  dateSet = 'updated'
) {
  if (setLastSyncedAtFromData) {
    return data
      .map((item) => item.attributes[`${dateSet}At`])
      .reduce((latest, date) => (latest > date ? latest : date))
  } else if (fromParams[0]) {
    const lastSyncedAt = fromParams
      .map((param) => param[`${dateSet}Until`])
      .sort((a, b) =>
        a instanceof Date && b instanceof Date ? a.getTime() - b.getTime() : 0
      )[0]
    return addDeltaToDate(lastSyncedAt, untilDelta * -1) // Subtract delta to get the actual updatedUntil date
  }
  return undefined
}

async function transformPipeline(data, dispatch, transformParams, meta) {
  let response
  for (const params of transformParams) {
    const nextData = response ? response.data : data
    response = await dispatch(createTransformAction(params, nextData, meta))
    if (response.status !== 'ok') {
      return response
    }
  }
  return response
}

async function transformData(
  data,
  dispatch,
  transformParams,
  meta,
  useIndividualTransform
) {
  if (useIndividualTransform) {
    return await Promise.all(
      data
        .map((item) => transformPipeline(item, dispatch, transformParams, meta))
        .map((p) => pLimit(1)(() => p))
    )
  } else {
    return [await transformPipeline(data, dispatch, transformParams, meta)]
  }
}

/**
 * Action to sync from one service to another.
 *
 * `retrieve` indicates which items to retrieve. The default is `all`, which
 * will retrieve all items from the `get` endpoint. Set `retrieve` to `updated`
 * to retrieve only items that are updated after the  `lastSyncedAt` date for
 * the `from` service. This is done by passing the `lastSyncedAt` date as a
 * parameter named `updatedAfter` to the `get` endpoint, and by actively
 * filter away any items received with `updatedAt` earlier than `lastSyncedAt`.
 * Set `retrieve` to `created` to do the same with `createdAfter` and
 * `createdAt`.
 *
 * The `lastSyncedAt` metadata will be set on the `from` service when items
 * are retrieved and updated.
 *
 * @param {Object} payload - Action payload (from, to, type, and retrieve)
 * @param {Object} resources - Dispatch function
 * @returns {Promise} Promise of the action result
 */
async function sync({ payload, meta = {} }, { dispatch, getService }) {
  debug('Action: SYNC')
  const dateSet = dateSetFromRetrieve(payload.retrieve)
  const fromParams = await generateFromParams(payload, dateSet, meta, dispatch)
  const { action: toAction = 'SET', ...toParams } = generateToParams(
    payload,
    fromParams,
    dateSet
  )
  const transformParams = generateTransformParams(payload, toParams)
  const { queueSet = true, metaKey, useIndividualSet = false } = payload
  const doneParams = generateDoneParams(payload)

  const results = await Promise.all(
    fromParams.map(
      getFromService(dispatch, payload.type, payload.noFilter, dateSet, meta)
    )
  )

  if (results.some((result) => result.status !== 'ok')) {
    return results.length === 1
      ? results[0]
      : createError(makeErrorString(results))
  }

  let data = flatten(results.map((result) => result.data)).filter(Boolean)

  if (data.length === 0 && payload.syncNoData !== true) {
    return createError(
      `No items to update from service '${fromParams[0].service}'`,
      'noaction'
    )
  }

  const lastSyncedAt =
    getLastSyncedAt(
      fromParams,
      data,
      payload.setLastSyncedAtFromData,
      payload.untilDelta,
      dateSet
    ) || new Date()

  // Dispatch transform action
  if (transformParams.length > 0) {
    const transformResults = await transformData(
      data,
      dispatch,
      transformParams,
      meta,
      payload.useIndividualTransform
    )

    if (transformResults.some((result) => result.status !== 'ok')) {
      return transformResults.length === 1
        ? transformResults[0]
        : createError(makeErrorString(transformResults))
    }

    data = flatten(transformResults.map((result) => result.data)).filter(
      Boolean
    )

    if (data.length === 0 && payload.syncNoData !== true) {
      return createError(
        `No items to update from service '${fromParams[0].service}' after transform action`,
        'noaction'
      )
    }
  }

  const setMetaActions = createSetMetas(
    fromParams,
    lastSyncedAt,
    metaKey,
    meta,
    dispatch,
    getService
  )
  const setActions = createSetActions(
    toAction,
    data,
    toParams,
    { ...meta, queue: queueSet },
    useIndividualSet
  )

  // Dispatch set actions
  const responses = await Promise.all(
    [...setMetaActions, ...setActions.map(dispatch)].map((p) =>
      pLimit(1)(() => p)
    )
  )

  // Get responses, excluding set meta actions
  const setResponses = responses.slice(setMetaActions.length)
  // Get error responses
  const errors = setResponses.filter(isError)

  // Dispatch done action
  if (doneParams && errors.length < setResponses.length) {
    const doneData = useIndividualSet
      ? data.filter((_item, index) => !isError(setResponses[index]))
      : data
    await dispatch(createDoneAction(doneData, doneParams, meta))
  }

  // Return SYNC response
  return {
    status: errors.length ? 'error' : 'ok',
    data: setResponses,
    ...(errors.length
      ? { error: `${errors.length} of ${setResponses.length} actions failed` }
      : {}),
  }
}

module.exports = sync
