import validateFilters from '../../utils/validateFilters.js'
import { arrayIncludes } from '../../utils/array.js'
import type { DataMapper, InitialState } from 'map-transform/types.js'
import type { TransformDefinition } from 'map-transform/typesNext.js'
import type { EndpointDef } from '../types.js'
import type { Action, MapOptions, Params, MapTransform } from '../../types.js'

const validateConditions = (validators: DataMapper<InitialState>[]) =>
  async function validateConditions(action: Action) {
    for (const validator of validators) {
      if (!(await validator(action, { rev: false }))) {
        return false
      }
    }
    return true
  }

function createConditionsValidator(
  conditions: TransformDefinition[] | undefined,
  mapOptions: MapOptions,
  mapTransform: MapTransform,
): (action: Action) => Promise<boolean> {
  if (!conditions) {
    return async () => true
  }

  const validators = conditions.map((condition) =>
    mapTransform(condition, mapOptions),
  )

  return validateConditions(validators)
}

const matchValue = (match?: string | string[], value?: string | string[]) =>
  arrayIncludes(match, value)

const hasParam = (params: Params | undefined, key: string) =>
  params && params[key] !== undefined // eslint-disable-line security/detect-object-injection

const matchType = ({ match = {} }: EndpointDef, { payload }: Action) =>
  !match.type || matchValue(match.type, payload.type)

const matchScope = ({ match = {} }: EndpointDef, { payload }: Action) =>
  !match.scope ||
  matchValue(
    match.scope,
    payload.id
      ? Array.isArray(payload.id)
        ? 'members'
        : 'member'
      : 'collection',
  )

const matchAction = ({ match = {} }: EndpointDef, { type }: Action) =>
  !match.action || matchValue(match.action, type)

const matchParams = (
  { match: { params } = {} }: EndpointDef,
  { payload }: Action,
) =>
  typeof params !== 'object' ||
  params === null ||
  Object.entries(params).every(
    ([key, isRequired]) => !isRequired || hasParam(payload, key),
  )

const matchIncoming = (
  { match: { incoming: incomingEndpoint } = {} }: EndpointDef,
  isIncoming: boolean,
) => incomingEndpoint === undefined || incomingEndpoint === isIncoming

// Whether the endpoint is able to handle the action. This applies also when the
// endpoint is picked by id.
const canHandle = (
  endpoint: EndpointDef,
  action: Action,
  isIncoming: boolean,
) =>
  matchType(endpoint, action) &&
  matchScope(endpoint, action) &&
  matchAction(endpoint, action) &&
  matchParams(endpoint, action) &&
  matchIncoming(endpoint, isIncoming)

const createRoutingMatcher = (
  { match = {} }: EndpointDef,
  mapTransform: MapTransform,
  mapOptions: MapOptions,
) => {
  const matchFilters = match.filters ? validateFilters(match.filters) : () => []
  const matchConditions = createConditionsValidator(
    match.conditions,
    mapOptions,
    mapTransform,
  )
  return async (action: Action) =>
    (await matchConditions(action)) && matchFilters(action).length === 0
}

/**
 * Return a function that tells whether the endpoint matches an action. When the
 * action has an `endpointId`, the endpoint with that id matches regardless of
 * conditions and filters, as long as it is able to handle the action.
 *
 * Endpoints are expected to be sorted with higher specificity first, so that
 * the first match is the best one.
 */
export default function isEndpointMatch(
  endpoint: EndpointDef,
  mapTransform: MapTransform,
  mapOptions: MapOptions,
): (action: Action, isIncoming?: boolean) => Promise<boolean> {
  const matchRouting = createRoutingMatcher(endpoint, mapTransform, mapOptions)

  return async (action, isIncoming = false) =>
    action.payload.endpointId
      ? endpoint.id === action.payload.endpointId &&
        canHandle(endpoint, action, isIncoming)
      : canHandle(endpoint, action, isIncoming) && (await matchRouting(action))
}
