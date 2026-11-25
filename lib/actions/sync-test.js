import test from 'ava'
import sinon from 'sinon'

import sync from './sync'

// Helpers

const responseFromArray = (responses) =>
  Array.isArray(responses) ? responses.shift() : responses

const setupDispatch =
  (responses = {}) =>
  async (action) => {
    const response = responseFromArray(responses[action.type])
    return response || { status: 'ok', data: [] }
  }

const ident = { id: 'johnf' }

const getService = (_type, _serviceId) => ({ meta: 'meta' })

// Tests

test('should dispatch GET to service', async (t) => {
  const dispatch = sinon.stub().resolves({ status: 'ok', data: [] })
  const action = {
    type: 'SYNC',
    payload: {
      from: { service: 'users', active: true },
      to: { service: 'store' },
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      active: true,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.deepEqual(dispatch.args[0][0], expected)
})

test('should return error when GET responds with error', async (t) => {
  const dispatch = sinon.stub().resolves({ status: 'notfound' })
  const payload = { from: 'users', to: 'store', type: 'user', retrieve: 'all' }

  const ret = await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.truthy(ret)
  t.is(ret.status, 'error')
  t.is(typeof ret.error, 'string')
})

test('should queue SET to target', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: { service: 'store', language: 'no' },
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData, jennyData],
      language: 'no',
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      cid: '12346',
      gid: '12345',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
  t.is(ret.data[0].status, 'queued')
})

test('should not return meta response', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'all',
      metaKey: 'products',
    },
    meta: { ident },
  }

  const ret = await sync(action, { dispatch, getService })

  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should queue one SET per data item when useIndividualSet is true', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: { service: 'store', language: 'no' },
      type: 'user',
      retrieve: 'all',
      useIndividualSet: true,
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected1 = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: johnData,
      language: 'no',
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      cid: '12346',
      gid: '12345',
    },
  }
  const expected2 = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: jennyData,
      language: 'no',
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      cid: '12346',
      gid: '12345',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected1))
  t.true(dispatch.calledWithMatch(expected2))
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 2)
})

test('should not queue SET when queueSet = false', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'ok' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: { service: 'store', language: 'no' },
      type: 'user',
      retrieve: 'all',
      queueSet: false,
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData, jennyData],
      language: 'no',
    },
    meta: {
      ident,
      project: 'project1',
      queue: false,
      cid: '12346',
      gid: '12345',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.is(ret.status, 'ok')
})

test.serial('should set lastSyncedAt on service', async (t) => {
  const lastSyncedAt = new Date()
  const clock = sinon.useFakeTimers(lastSyncedAt)
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [{ id: 'john', type: 'user' }] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: { from: 'users', to: 'store', type: 'user', retrieve: 'all' },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'SET_META',
    payload: { service: 'users', meta: { lastSyncedAt } },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))

  clock.restore()
})

test.serial('should set lastSyncedAt on service with metaKey', async (t) => {
  const lastSyncedAt = new Date()
  const clock = sinon.useFakeTimers(lastSyncedAt)
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [{ id: 'john', type: 'user' }] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'all',
      metaKey: 'products',
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'SET_META',
    payload: { service: 'users', metaKey: 'products', meta: { lastSyncedAt } },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))

  clock.restore()
})

test('should set lastSyncedAt to updatedUntil on service', async (t) => {
  const updatedAfter = new Date('2020-09-01T00:00:00Z')
  const updatedUntil = new Date('2020-09-01T23:59:59Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'john',
            type: 'user',
            attributes: { updatedAt: new Date('2020-09-01T18:43:11Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedAfter,
      updatedUntil,
    },
    meta: { ident },
  }

  await sync(action, { dispatch, getService })

  t.is(dispatch.callCount, 3)
  const setMetaAction = dispatch.args[1][0]
  t.is(setMetaAction.type, 'SET_META')
  t.deepEqual(setMetaAction.payload.meta.lastSyncedAt, updatedUntil)
})

test('should set lastSyncedAt to the latest updated date from data', async (t) => {
  const updatedAfter = new Date('2020-09-01T00:00:00Z')
  const updatedUntil = new Date('2020-09-01T23:59:59Z')
  const updatedAt = new Date('2020-09-01T18:43:11Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          { id: 'lucyk', type: 'user', attributes: { updatedAt } },
          {
            id: 'john',
            type: 'user',
            attributes: { updatedAt: new Date('2020-09-01T11:13:09Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedAfter,
      updatedUntil,
      setLastSyncedAtFromData: true,
    },
    meta: { ident },
  }

  await sync(action, { dispatch, getService })

  t.is(dispatch.callCount, 3)
  const setMetaAction = dispatch.args[1][0]
  t.is(setMetaAction.type, 'SET_META')
  t.deepEqual(setMetaAction.payload.meta.lastSyncedAt, updatedAt)
})

test('should not set lastSyncedAt when service has no meta', async (t) => {
  const getService = (type, serviceId) => ({ meta: undefined })
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [{ id: 'john', type: 'user' }] },
      SET: { status: 'queued' },
    })
  )
  const payload = { from: 'users', to: 'store', type: 'user', retrieve: 'all' }

  await sync(
    { type: 'SYNC', payload, meta: { ident } },
    { dispatch, getService }
  )

  t.false(dispatch.calledWithMatch({ type: 'SET_META' }))
})

test('should dispatch done action', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      done: { isDone: true },
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'SET',
    payload: {
      service: 'users',
      type: 'user',
      data: [johnData, jennyData],
      isDone: true,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should dispatch done action with custom action type', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      done: { isDone: true, action: 'SET_DONE' },
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'SET_DONE',
    payload: {
      service: 'users',
      type: 'user',
      data: [johnData, jennyData],
      isDone: true,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should not dispatch done action when SET fails', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'error', error: 'Could not set' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      done: { isDone: true },
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'SET',
    payload: {
      service: 'users',
      type: 'user',
      data: [johnData, jennyData],
      isDone: true,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.false(dispatch.calledWithMatch(expected))
  t.is(ret.status, 'error', ret.error)
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should dispatch done action when some SETs succeedes', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      SET: [{ status: 'queued' }, { status: 'error', error: 'Failed' }],
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      done: { isDone: true },
      type: 'user',
      retrieve: 'all',
      useIndividualSet: true,
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected = {
    type: 'SET',
    payload: {
      service: 'users',
      type: 'user',
      data: [johnData],
      isDone: true,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.deepEqual(dispatch.args[4][0], expected)
  t.is(ret.status, 'error', ret.error)
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 2)
})

test('should do nothing when there is no updates', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [] },
      SET: { status: 'queued' },
    })
  )
  const payload = { from: 'users', to: 'store', type: 'user', retrieve: 'all' }

  const ret = await sync(
    { type: 'SYNC', payload, meta: { ident } },
    { dispatch, getService }
  )

  t.false(dispatch.calledWithMatch({ type: 'SET_META' }))
  t.is(ret.status, 'noaction')
})

test('should set 0 items for empty array when syncNoData flag is set', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [] },
      SET: { status: 'queued', data: [] },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'all',
    syncNoData: true,
  }

  const ret = await sync(
    { type: 'SYNC', payload, meta: { ident } },
    { dispatch, getService }
  )

  t.is(ret.status, 'ok')
  t.is(ret.data.length, 1)
  t.deepEqual(ret.data[0].data, [])
})

test('should set 0 items for undefined when syncNoData flag is set', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: undefined },
      SET: { status: 'queued', data: [] },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'all',
    syncNoData: true,
  }

  const ret = await sync(
    { type: 'SYNC', payload, meta: { ident } },
    { dispatch, getService }
  )

  t.is(ret.status, 'ok')
  t.is(ret.data.length, 1)
  t.deepEqual(ret.data[0].data, [])
})

test('should not set lastSyncedAt when there is no updates after date filter', async (t) => {
  const updatedAt = new Date('2017-05-12T13:04:32Z')
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      GET: {
        status: 'ok',
        data: [{ id: 'john', type: 'user', attributes: { updatedAt } }],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.false(dispatch.calledWithMatch({ type: 'SET_META' }))
})

test('should pass updatedAfter as param when retrieving updated', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: { from: 'users', to: 'store', type: 'user', retrieve: 'updated' },
    meta: {},
  }

  await sync(action, { dispatch, getService })

  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.deepEqual(getAction.payload.updatedAfter, lastSyncedAt)
})

test('should set updatedUntil to now when retrieving updated', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: { from: 'users', to: 'store', type: 'user', retrieve: 'updated' },
    meta: {},
  }
  const now = new Date()

  await sync(action, { dispatch, getService })

  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.true(getAction.payload.updatedUntil instanceof Date)
  t.true(getAction.payload.updatedUntil >= now)
  t.true(getAction.payload.updatedUntil < new Date(now.getTime() + 100))
})

test('should not set updatedUntil with value open to now when retrieving updated', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedUntil: 'open',
    },
    meta: {},
  }

  await sync(action, { dispatch, getService })

  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.is(getAction.payload.updatedUntil, undefined)
})

test('should pass updatedAfter as param when retrieving updated with metaKey', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      metaKey: 'products',
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'GET_META',
    payload: {
      service: 'users',
      metaKey: 'products',
      keys: 'lastSyncedAt',
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should not pass updatedAfter when not set as metadata', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt: null } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.false(
    dispatch.calledWithMatch({ payload: { updatedAfter: sinon.match.date } })
  )
})

test('should not pass updatedAfter when metadata not found', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'notfound', error: 'Not found' },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.false(
    dispatch.calledWithMatch({ payload: { updatedAfter: sinon.match.date } })
  )
})

test('should pass on updatedAfter and updatedUntil when set on payload', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedAfter,
      updatedUntil,
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      updatedAfter,
      updatedUntil,
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }
  const notExpected = {
    type: 'GET_META',
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.false(dispatch.calledWithMatch(notExpected))
})

test('should pass on updatedSince', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      updatedAfter,
      updatedSince: new Date(updatedAfter.getTime() + 1),
      updatedUntil,
    },
  }
  const notExpected = {
    type: 'GET_META',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.false(dispatch.calledWithMatch(notExpected))
})

test('should adjust dates from afterDelta and untilDelta', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
    afterDelta: 1000,
    untilDelta: -1,
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      updatedAfter: new Date('2017-05-14T00:00:00.999Z'),
      updatedSince: new Date('2017-05-14T00:00:01.000Z'),
      updatedUntil: new Date('2017-05-14T23:59:59.998Z'),
    },
  }
  const notExpected = {
    type: 'GET_META',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.false(dispatch.calledWithMatch(notExpected))
})

test('should set lastSyncedAt on service without delta', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'john',
            type: 'user',
            attributes: { updatedAt: new Date('2017-05-14T08:44:14') },
            relationships: {},
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      untilDelta: -3600000,
      updatedAfter: new Date('2017-05-14T00:00:00.999Z'),
      updatedUntil: new Date('2017-05-14T23:59:59.998Z'),
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expectedGet = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      updatedAfter: new Date('2017-05-14T00:00:00.999Z'),
      updatedUntil: new Date('2017-05-14T22:59:59.998Z'),
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }
  const expectedSetMeta = {
    type: 'SET_META',
    payload: {
      service: 'users',
      meta: { lastSyncedAt: new Date('2017-05-14T23:59:59.998Z') },
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expectedGet))
  t.true(dispatch.calledWithMatch(expectedSetMeta))
})

test('should pass on updatedAfter and updatedUntil as dates when set as iso strings', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const updatedAfter = '2017-05-13T23:59:59.999Z'
  const updatedUntil = '2017-05-14T23:59:59.999Z'
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      updatedAfter: new Date(updatedAfter),
      updatedUntil: new Date(updatedUntil),
    },
  }
  const notExpected = {
    type: 'GET_META',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.false(dispatch.calledWithMatch(notExpected))
})

test('should filter out items before updatedAfter', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const date1 = new Date('2017-05-12T13:04:32Z')
  const date2 = new Date('2017-05-13T18:45:03Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      GET: {
        status: 'ok',
        data: [
          { id: 'ent1', attributes: { updatedAt: date1 } },
          { id: 'ent2', attributes: { updatedAt: date2 } },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
  }
  const expected = {
    type: 'SET',
    payload: {
      data: sinon.match(
        (value) => value.length === 1 && value[0].id === 'ent2'
      ),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should filter out items before updatedAfter and after updatedUntil', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const date1 = new Date('2017-05-13T23:59:59.999Z')
  const date2 = new Date('2017-05-14T18:43:01Z')
  const date3 = new Date('2017-05-15T01:35:40Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          { id: 'ent1', attributes: { updatedAt: date1 } },
          { id: 'ent2', attributes: { updatedAt: date2 } },
          { id: 'ent3', attributes: { updatedAt: date3 } },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.is(dispatch.args[2][0].type, 'SET')
  t.is(dispatch.args[2][0].payload.data.length, 1)
  t.is(dispatch.args[2][0].payload.data[0].id, 'ent2')
})

test('should not filter when noFilter is true', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const date1 = new Date('2017-05-13T23:59:59.999Z')
  const date2 = new Date('2017-05-14T18:43:01Z')
  const date3 = new Date('2017-05-15T01:35:40Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          { id: 'ent1', attributes: { updatedAt: date1 } },
          { id: 'ent2', attributes: { updatedAt: date2 } },
          { id: 'ent3', attributes: { updatedAt: date3 } },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
    noFilter: true,
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.is(dispatch.args[2][0].type, 'SET')
  t.is(dispatch.args[2][0].payload.data.length, 3)
})

test('should set updatedAfter and updatedUntil on SET action', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: { updatedAt: new Date('2017-05-14T18:43:01Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedAfter,
      updatedUntil,
    },
  }

  await sync(action, { dispatch, getService })

  t.is(dispatch.callCount, 3)
  t.is(dispatch.args[2][0].type, 'SET')
  t.deepEqual(dispatch.args[2][0].payload.updatedAfter, updatedAfter)
  t.deepEqual(dispatch.args[2][0].payload.updatedUntil, updatedUntil)
})

test('should set updatedUntil to now on SET action', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: { updatedAt: new Date('2017-05-14T18:43:01Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedAfter,
    },
  }
  const now = new Date()

  await sync(action, { dispatch, getService })

  t.is(dispatch.callCount, 3)
  t.is(dispatch.args[2][0].type, 'SET')
  t.deepEqual(dispatch.args[2][0].payload.updatedAfter, updatedAfter)
  t.true(dispatch.args[2][0].payload.updatedUntil instanceof Date)
  t.true(dispatch.args[2][0].payload.updatedUntil >= now)
  t.true(
    dispatch.args[2][0].payload.updatedUntil < new Date(now.getTime() + 100)
  )
})

test('should not filter away items based on updatedUntil when updatedUntil is open', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedAt = new Date(Date.now() + 5000)
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [{ id: 'ent1', attributes: { updatedAt } }],
      },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
      updatedAfter,
      updatedUntil: 'open',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.is(ret.status, 'ok')
  t.is(ret.data.length, 1)
  t.is(dispatch.args[2][0].payload.updatedUntil, undefined)
})

test('should not set updatedAfter and updatedUntil on SET action', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: { updatedAt: new Date('2017-05-14T18:43:01Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'all',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.is(dispatch.args[2][0].type, 'SET')
  t.is(typeof dispatch.args[2][0].payload.updatedAfter, 'undefined')
  t.is(typeof dispatch.args[2][0].payload.updatedUntil, 'undefined')
})

test('should pass ident to GET_META', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      to: 'store',
      type: 'user',
      retrieve: 'updated',
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'GET_META',
    payload: {
      service: 'users',
      keys: 'lastSyncedAt',
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should combine and set items from several from-actions', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const date1 = new Date('2017-05-12T13:04:32Z')
  const date2 = new Date('2017-05-13T18:45:03Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      GET: [
        {
          status: 'ok',
          data: [
            { id: 'ent1', attributes: { updatedAt: date1 } },
            { id: 'ent2', attributes: { updatedAt: date2 } },
          ],
        },
        {
          status: 'ok',
          data: [
            { id: 'ent3', attributes: { updatedAt: date1 } },
            { id: 'ent4', attributes: { updatedAt: date2 } },
          ],
        },
      ],
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: [
        { service: 'users', department: 'west' },
        { service: 'users', department: 'east' },
      ],
      to: 'store',
      type: 'user',
      retrieve: 'updated',
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'SET',
    payload: {
      data: sinon.match(
        (value) =>
          value.length === 2 && value[0].id === 'ent2' && value[1].id === 'ent4'
      ),
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should override action on from and to', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET_SPECIAL: {
        status: 'ok',
        data: [
          { id: 'ent2', type: 'entry', attributes: {}, relationships: {} },
        ],
      },
      SET_SPECIAL: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: { service: 'users', department: 'west', action: 'GET_SPECIAL' },
      to: { service: 'store', action: 'SET_SPECIAL' },
      type: 'user',
      retrieve: 'updated',
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected = {
    type: 'SET_SPECIAL',
    payload: {
      data: sinon.match(
        (value) => value.length === 1 && value[0].id === 'ent2'
      ),
    },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should run data through transform action', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const jennyDataMod = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny', admin: true },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      PREPARE_DATA: { status: 'ok', data: [johnData, jennyDataMod] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      transform: { action: 'PREPARE_DATA' },
      to: 'store',
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected1 = {
    type: 'PREPARE_DATA',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData, jennyData],
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }
  const expected3 = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData, jennyDataMod],
      updatedAfter: undefined,
      updatedUntil: undefined,
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      cid: '12346',
      gid: '12345',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.callCount >= 4, `Called ${dispatch.callCount} times`)
  t.deepEqual(dispatch.args[1][0], expected1)
  t.deepEqual(dispatch.args[3][0], expected3)
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should run data through several transform actions', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const jennyDataMod = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny', admin: true },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: [
        { status: 'ok', data: [johnData, jennyData] },
        { status: 'ok', data: [johnData] },
        { status: 'ok', data: [jennyData] },
      ],
      PREPARE_DATA: [
        { status: 'ok', data: [johnData] },
        { status: 'ok', data: [jennyDataMod] },
      ],
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      useIndividualTransform: true,
      transform: [{ action: 'GET' }, { action: 'PREPARE_DATA' }],
      to: 'store',
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected1 = {
    type: 'GET',
    payload: {
      service: 'store',
      type: 'user',
      data: johnData,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }
  const expected2 = {
    type: 'PREPARE_DATA',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData],
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }
  const expected6 = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData, jennyDataMod],
      updatedAfter: undefined,
      updatedUntil: undefined,
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      cid: '12346',
      gid: '12345',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.callCount >= 7, `Called ${dispatch.callCount} times`)
  t.deepEqual(dispatch.args[1][0], expected1)
  t.deepEqual(dispatch.args[3][0], expected2)
  t.deepEqual(dispatch.args[6][0], expected6)
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should not set when transform action returns no data', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      PREPARE_DATA: { status: 'ok', data: [] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      transform: { action: 'PREPARE_DATA' },
      to: 'store',
      type: 'user',
      retrieve: 'all',
    },
    meta: { ident, project: 'project1' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.is(ret.status, 'noaction')
  t.is(
    ret.error,
    "No items to update from service 'users' after transform action"
  )
  t.is(dispatch.callCount, 2)
})

test('should use specified payload for transform action', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      PREPARE_DATA: { status: 'ok', data: [johnData, jennyData] },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      transform: {
        action: 'PREPARE_DATA',
        type: 'account',
        service: 'accounts',
        serviceFrom: 'users',
        archived: false,
      },
      to: 'store',
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected1 = {
    type: 'PREPARE_DATA',
    payload: {
      type: 'account',
      service: 'accounts',
      serviceFrom: 'users',
      archived: false,
      data: [johnData, jennyData],
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.callCount >= 2, `Called ${dispatch.callCount} times`)
  t.deepEqual(dispatch.args[1][0], expected1)
  t.is(ret.status, 'ok')
})

test('should queue one transform per data item when useIndividualTransform is true', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const jennyDataMod = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny', admin: true },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      PREPARE_DATA: [
        { status: 'ok', data: [johnData] },
        { status: 'ok', data: [jennyDataMod] },
      ],
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      useIndividualTransform: true,
      from: 'users',
      transform: { action: 'PREPARE_DATA' },
      to: 'store',
      type: 'user',
      retrieve: 'all',
    },
    meta: {
      ident,
      project: 'project1',
      id: '12345',
      cid: '12346',
      gid: '12347',
    },
  }
  const expected1 = {
    type: 'PREPARE_DATA',
    payload: {
      service: 'store',
      type: 'user',
      data: johnData,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }
  const expected2 = {
    type: 'PREPARE_DATA',
    payload: {
      service: 'store',
      type: 'user',
      data: jennyData,
    },
    meta: { ident, project: 'project1', cid: '12346', gid: '12345' },
  }
  const expected4 = {
    type: 'SET',
    payload: {
      service: 'store',
      type: 'user',
      data: [johnData, jennyDataMod],
      updatedAfter: undefined,
      updatedUntil: undefined,
    },
    meta: {
      ident,
      project: 'project1',
      queue: true,
      cid: '12346',
      gid: '12345',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.true(dispatch.callCount >= 5, `Called ${dispatch.callCount} times`)
  t.deepEqual(dispatch.args[1][0], expected1)
  t.deepEqual(dispatch.args[2][0], expected2)
  t.deepEqual(dispatch.args[4][0], expected4)
  t.is(ret.status, 'ok')
  t.true(Array.isArray(ret.data))
  t.is(ret.data.length, 1)
})

test('should return error when transform action fails', async (t) => {
  const johnData = { id: 'john', type: 'user', attributes: { name: 'John' } }
  const jennyData = {
    id: 'jenny',
    type: 'user',
    attributes: { name: 'Jenny' },
  }
  const dispatch = sinon.spy(
    setupDispatch({
      GET: { status: 'ok', data: [johnData, jennyData] },
      PREPARE_DATA: { status: 'error', error: 'Oh, we messed up again' },
      SET: { status: 'queued' },
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: 'users',
      transform: { action: 'PREPARE_DATA' },
      to: 'store',
      type: 'user',
      retrieve: 'all',
    },
    meta: { ident, project: 'project1' },
  }

  const ret = await sync(action, { dispatch, getService })

  t.is(ret.status, 'error', ret.error)
  t.is(ret.error, 'Oh, we messed up again')
  t.is(dispatch.callCount, 2)
})

test.serial('should set meta on several services', async (t) => {
  const lastSyncedAt = new Date()
  const clock = sinon.useFakeTimers(lastSyncedAt)
  const attributes = {}
  const dispatch = sinon.spy(
    setupDispatch({
      GET: [
        {
          status: 'ok',
          data: [
            { id: 'ent1', attributes },
            { id: 'ent2', attributes },
          ],
        },
        {
          status: 'ok',
          data: [
            { id: 'ent3', attributes },
            { id: 'ent4', attributes },
          ],
        },
      ],
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: [
        { service: 'users', department: 'west' },
        { service: 'accounts', department: 'east' },
      ],
      to: 'store',
      type: 'user',
      retrieve: 'updated',
    },
    meta: { ident, id: '12345', cid: '12346', gid: '12347' },
  }
  const expected1 = {
    type: 'SET_META',
    payload: { service: 'users', meta: { lastSyncedAt } },
    meta: { ident, cid: '12346', gid: '12345' },
  }
  const expected2 = {
    type: 'SET_META',
    payload: { service: 'accounts', meta: { lastSyncedAt } },
    meta: { ident, cid: '12346', gid: '12345' },
  }

  await sync(action, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected1))
  t.true(dispatch.calledWithMatch(expected2))

  clock.restore()
})

test('should return error when one of several gets returns with error', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: [
        {
          status: 'ok',
          data: [
            { id: 'ent1', attributes: {} },
            { id: 'ent2', attributes: {} },
          ],
        },
        { status: 'error', error: 'Could not do it' },
      ],
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: [
        { service: 'users', department: 'west' },
        { service: 'users', department: 'east' },
      ],
      to: 'store',
      type: 'user',
      retrieve: 'updated',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.is(ret.status, 'error')
  t.is(typeof ret.error, 'string')
})

test('should return error when all gets return with error', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: [
        { status: 'error', error: 'Terrible mistake' },
        { status: 'error', error: 'Could not do it' },
      ],
    })
  )
  const action = {
    type: 'SYNC',
    payload: {
      from: [
        { service: 'users', department: 'west' },
        { service: 'users', department: 'east' },
      ],
      to: 'store',
      type: 'user',
      retrieve: 'updated',
    },
  }

  const ret = await sync(action, { dispatch, getService })

  t.is(ret.status, 'error')
  t.is(typeof ret.error, 'string')
})

test('should pass updatedBefore as one ms after updatedUntil', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(setupDispatch({ SET: { status: 'queued' } }))
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      updatedAfter,
      updatedSince: new Date('2017-05-14T00:00:00.000Z'),
      updatedUntil,
      updatedBefore: new Date('2017-05-15T00:00:00.000Z'),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should pass updatedBefore as one ms after updatedUntil set to now', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.true(getAction.payload.updatedUntil instanceof Date)
  t.deepEqual(
    getAction.payload.updatedBefore,
    new Date(getAction.payload.updatedUntil.getTime() + 1)
  )
})

test('should pass updatedBefore adjusted with untilDelta', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(setupDispatch({ SET: { status: 'queued' } }))
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
    untilDelta: -1000,
  }
  const expected = {
    type: 'GET',
    payload: {
      updatedUntil: new Date('2017-05-14T23:59:58.999Z'),
      updatedBefore: new Date('2017-05-14T23:59:59.000Z'),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should not pass updatedBefore when updatedUntil is open', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedUntil: 'open',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.false(getAction.payload.hasOwnProperty('updatedBefore'))
})

test('should derive updatedAfter and updatedUntil from updatedSince and updatedBefore', async (t) => {
  const updatedSince = new Date('2017-05-14T00:00:00.000Z')
  const updatedBefore = new Date('2017-05-15T00:00:00.000Z')
  const dispatch = sinon.spy(setupDispatch({ SET: { status: 'queued' } }))
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedSince,
    updatedBefore,
  }
  const expected = {
    type: 'GET',
    payload: {
      updatedAfter: new Date('2017-05-13T23:59:59.999Z'),
      updatedSince,
      updatedUntil: new Date('2017-05-14T23:59:59.999Z'),
      updatedBefore,
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.false(dispatch.calledWithMatch({ type: 'GET_META' }))
})

test('should derive dates from updatedSince and updatedBefore as iso strings', async (t) => {
  const dispatch = sinon.spy(setupDispatch({ SET: { status: 'queued' } }))
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedSince: '2017-05-14T00:00:00.000Z',
    updatedBefore: '2017-05-15T00:00:00.000Z',
  }
  const expected = {
    type: 'GET',
    payload: {
      updatedAfter: new Date('2017-05-13T23:59:59.999Z'),
      updatedUntil: new Date('2017-05-14T23:59:59.999Z'),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should prefer updatedAfter and updatedUntil over updatedSince and updatedBefore', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(setupDispatch({ SET: { status: 'queued' } }))
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedSince: new Date('2017-05-01T00:00:00.000Z'),
    updatedUntil,
    updatedBefore: new Date('2017-05-31T00:00:00.000Z'),
  }
  const expected = {
    type: 'GET',
    payload: {
      updatedAfter,
      updatedSince: new Date('2017-05-14T00:00:00.000Z'),
      updatedUntil,
      updatedBefore: new Date('2017-05-15T00:00:00.000Z'),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should set updatedSince and updatedBefore on SET action', async (t) => {
  const updatedAfter = new Date('2017-05-13T23:59:59.999Z')
  const updatedUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: { updatedAt: new Date('2017-05-14T18:43:01Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'updated',
    updatedAfter,
    updatedUntil,
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const setPayload = dispatch.args[2][0].payload
  t.is(dispatch.args[2][0].type, 'SET')
  t.deepEqual(setPayload.updatedAfter, updatedAfter)
  t.deepEqual(setPayload.updatedSince, new Date('2017-05-14T00:00:00.000Z'))
  t.deepEqual(setPayload.updatedUntil, updatedUntil)
  t.deepEqual(setPayload.updatedBefore, new Date('2017-05-15T00:00:00.000Z'))
})

test('should pass lastSyncedAt as createdAfter when retrieving created', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    metaKey: 'products',
  }
  const expectedGetMeta = {
    type: 'GET_META',
    payload: { service: 'users', metaKey: 'products', keys: 'lastSyncedAt' },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expectedGetMeta))
  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.deepEqual(getAction.payload.createdAfter, lastSyncedAt)
  t.deepEqual(
    getAction.payload.createdSince,
    new Date('2017-05-13T18:43:00.001Z')
  )
  t.true(getAction.payload.createdUntil instanceof Date)
  t.deepEqual(
    getAction.payload.createdBefore,
    new Date(getAction.payload.createdUntil.getTime() + 1)
  )
  t.is(getAction.payload.updatedAfter, undefined)
  t.is(getAction.payload.updatedUntil, undefined)
})

test('should pass created dates adjusted with deltas when set on payload', async (t) => {
  const dispatch = sinon.spy(setupDispatch({ SET: { status: 'queued' } }))
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdSince: new Date('2017-05-14T00:00:00.000Z'),
    createdUntil: new Date('2017-05-14T23:59:59.999Z'),
    afterDelta: 1000,
    untilDelta: -1,
  }
  const expected = {
    type: 'GET',
    payload: {
      service: 'users',
      type: 'user',
      createdAfter: new Date('2017-05-14T00:00:00.999Z'),
      createdSince: new Date('2017-05-14T00:00:01.000Z'),
      createdUntil: new Date('2017-05-14T23:59:59.998Z'),
      createdBefore: new Date('2017-05-14T23:59:59.999Z'),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
  t.false(dispatch.calledWithMatch({ type: 'GET_META' }))
})

test('should not set createdUntil when open', async (t) => {
  const lastSyncedAt = new Date('2017-05-13T18:43:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET_META: { status: 'ok', data: { meta: { lastSyncedAt } } },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdUntil: 'open',
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const getAction = dispatch.args[1][0]
  t.is(getAction.type, 'GET')
  t.is(getAction.payload.createdUntil, undefined)
  t.false(getAction.payload.hasOwnProperty('createdBefore'))
})

test('should filter on createdAt when retrieving created', async (t) => {
  const createdAfter = new Date('2017-05-13T00:00:00Z')
  const createdUntil = new Date('2017-05-14T00:00:00Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: {
              createdAt: new Date('2017-05-12T13:04:32Z'),
              updatedAt: new Date('2017-05-13T13:04:32Z'),
            },
          },
          {
            id: 'ent2',
            attributes: {
              createdAt: new Date('2017-05-13T18:45:03Z'),
              updatedAt: new Date('2017-05-15T18:45:03Z'),
            },
          },
          {
            id: 'ent3',
            attributes: {
              createdAt: new Date('2017-05-14T18:45:03Z'),
              updatedAt: new Date('2017-05-14T18:45:03Z'),
            },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdAfter,
    createdUntil,
  }
  const expected = {
    type: 'SET',
    payload: {
      data: sinon.match(
        (value) => value.length === 1 && value[0].id === 'ent2'
      ),
    },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should not filter on createdAt when noFilter is true', async (t) => {
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: { createdAt: new Date('2017-05-12T13:04:32Z') },
          },
          {
            id: 'ent2',
            attributes: { createdAt: new Date('2017-05-13T18:45:03Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdAfter: new Date('2017-05-13T00:00:00Z'),
    createdUntil: new Date('2017-05-14T00:00:00Z'),
    noFilter: true,
  }
  const expected = {
    type: 'SET',
    payload: { data: sinon.match((value) => value.length === 2) },
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  t.true(dispatch.calledWithMatch(expected))
})

test('should set lastSyncedAt to createdUntil on service', async (t) => {
  const createdAfter = new Date('2020-09-01T00:00:00Z')
  const createdUntil = new Date('2020-09-01T23:59:59Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'john',
            type: 'user',
            attributes: { createdAt: new Date('2020-09-01T18:43:11Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdAfter,
    createdUntil,
    untilDelta: -1000,
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const setMetaAction = dispatch.args[1][0]
  t.is(setMetaAction.type, 'SET_META')
  t.deepEqual(setMetaAction.payload.meta.lastSyncedAt, createdUntil)
})

test('should set lastSyncedAt to the latest created date from data', async (t) => {
  const createdAt = new Date('2020-09-01T18:43:11Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'lucyk',
            type: 'user',
            attributes: {
              createdAt,
              updatedAt: new Date('2020-09-01T20:00:00Z'),
            },
          },
          {
            id: 'john',
            type: 'user',
            attributes: {
              createdAt: new Date('2020-09-01T12:00:00Z'),
              updatedAt: new Date('2020-09-01T21:00:00Z'),
            },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdAfter: new Date('2020-09-01T00:00:00Z'),
    createdUntil: new Date('2020-09-01T23:59:59Z'),
    setLastSyncedAtFromData: true,
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const setMetaAction = dispatch.args[1][0]
  t.is(setMetaAction.type, 'SET_META')
  t.deepEqual(setMetaAction.payload.meta.lastSyncedAt, createdAt)
})

test('should set created dates on SET action', async (t) => {
  const createdAfter = new Date('2017-05-13T23:59:59.999Z')
  const createdUntil = new Date('2017-05-14T23:59:59.999Z')
  const dispatch = sinon.spy(
    setupDispatch({
      GET: {
        status: 'ok',
        data: [
          {
            id: 'ent1',
            attributes: { createdAt: new Date('2017-05-14T18:43:01Z') },
          },
        ],
      },
      SET: { status: 'queued' },
    })
  )
  const payload = {
    from: 'users',
    to: 'store',
    type: 'user',
    retrieve: 'created',
    createdAfter,
    createdUntil,
  }

  await sync({ type: 'SYNC', payload }, { dispatch, getService })

  const setPayload = dispatch.args[2][0].payload
  t.is(dispatch.args[2][0].type, 'SET')
  t.deepEqual(setPayload.createdAfter, createdAfter)
  t.deepEqual(setPayload.createdSince, new Date('2017-05-14T00:00:00.000Z'))
  t.deepEqual(setPayload.createdUntil, createdUntil)
  t.deepEqual(setPayload.createdBefore, new Date('2017-05-15T00:00:00.000Z'))
  t.is(setPayload.updatedAfter, undefined)
  t.is(setPayload.updatedUntil, undefined)
})
