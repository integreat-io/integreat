import test from 'node:test'
import assert from 'node:assert/strict'
import mapTransform from 'map-transform'
import Service from './service/Service.js'
import createMapOptions from './utils/createMapOptions.js'
import jsonResources from './tests/helpers/resources/index.js'
import type { Transformer } from 'map-transform/types.js'
import type { EndpointDef } from './service/types.js'

import createEndpointMatcher from './createEndpointMatcher.js'

// Setup

const isSecret: Transformer = () => () => (value) => value === 'secret'

const secretCondition = [
  { $apply: 'getSource' },
  { $transform: 'map', dictionary: 'sources' },
  { $transform: 'isSecret' },
]

const definitions = {
  mutations: { getSource: 'payload.source' },
  dictionaries: { sources: [['hidden', 'secret'] as const] },
}

const resources = { transformers: { isSecret } }

// Tests

test('should return the matching endpoint definition with its id', async () => {
  const endpointDefs = [
    { id: 'getUsers', match: { action: 'GET', type: 'user' } },
    { id: 'getEntries', match: { action: 'GET', type: 'entry' } },
  ]
  const action = { type: 'GET', payload: { type: 'entry' } }
  const expected = { id: 'getEntries', match: { action: 'GET', type: 'entry' } }

  const match = createEndpointMatcher(endpointDefs)
  const ret = await match(action)

  assert.deepEqual(ret, expected)
})

test('should return undefined when no endpoint matches', async () => {
  const endpointDefs = [
    { id: 'getUsers', match: { action: 'GET', type: 'user' } },
  ]
  const action = { type: 'GET', payload: { type: 'entry' } }

  const match = createEndpointMatcher(endpointDefs)
  const ret = await match(action)

  assert.equal(ret, undefined)
})

test('should prefer the more specific endpoint over list order', async () => {
  const endpointDefs = [
    { id: 'getAll', match: { action: 'GET' } },
    { id: 'getEntries', match: { action: 'GET', type: 'entry' } },
  ]
  const action = { type: 'GET', payload: { type: 'entry' } }

  const match = createEndpointMatcher(endpointDefs)
  const ret = await match(action)

  assert.equal(ret?.id, 'getEntries')
})

test('should use list order when endpoints are equally specific', async () => {
  const endpointDefs = [
    { id: 'first', match: { action: 'GET', type: 'entry' } },
    { id: 'second', match: { action: 'GET', type: 'entry' } },
  ]
  const action = { type: 'GET', payload: { type: 'entry' } }

  const match = createEndpointMatcher(endpointDefs)
  const ret = await match(action)

  assert.equal(ret?.id, 'first')
})

test('should treat scope all as no scope', async () => {
  const endpointDefs = [
    { id: 'all', match: { action: 'GET', scope: 'all' } },
    { id: 'noScope', match: { action: 'GET' } },
  ]
  const action = { type: 'GET', payload: { type: 'entry', id: 'ent1' } }

  const match = createEndpointMatcher(endpointDefs)
  const ret = await match(action)

  assert.equal(ret?.id, 'all')
})

test('should only match incoming endpoints for incoming actions', async () => {
  const endpointDefs = [
    { id: 'incoming', match: { action: 'SET', incoming: true } },
    { id: 'outgoing', match: { action: 'SET', incoming: false } },
  ]
  const action = { type: 'SET', payload: { type: 'entry' } }

  const match = createEndpointMatcher(endpointDefs)
  const retIncoming = await match(action, true)
  const retOutgoing = await match(action)

  assert.equal(retIncoming?.id, 'incoming')
  assert.equal(retOutgoing?.id, 'outgoing')
})

test('should match on conditions using transformers, mutations, and dictionaries', async () => {
  const endpointDefs = [
    { id: 'public', match: { action: 'GET' } },
    { id: 'secret', match: { action: 'GET', conditions: [secretCondition] } },
  ]
  const secretAction = {
    type: 'GET',
    payload: { type: 'entry', source: 'hidden' },
  }
  const publicAction = {
    type: 'GET',
    payload: { type: 'entry', source: 'open' },
  }

  const match = createEndpointMatcher(endpointDefs, definitions, resources)
  const retSecret = await match(secretAction)
  const retPublic = await match(publicAction)

  assert.equal(retSecret?.id, 'secret')
  assert.equal(retPublic?.id, 'public')
})

test('should match by endpointId even when conditions do not match', async () => {
  const endpointDefs = [
    { id: 'public', match: { action: 'GET' } },
    { id: 'secret', match: { action: 'GET', conditions: [secretCondition] } },
  ]
  const action = {
    type: 'GET',
    payload: { type: 'entry', source: 'open', endpointId: 'secret' },
  }

  const match = createEndpointMatcher(endpointDefs, definitions, resources)
  const ret = await match(action)

  assert.equal(ret?.id, 'secret')
})

test('should return the definition object it was given', async () => {
  const endpointDef = { id: 'all', match: { action: 'GET', scope: 'all' } }
  const action = { type: 'GET', payload: { type: 'entry' } }

  const match = createEndpointMatcher([endpointDef])
  const ret = await match(action)

  assert.equal(ret, endpointDef)
})

test('should give the same endpoint as a service', async () => {
  const endpointDefs: EndpointDef[] = [
    { id: 'getAll', match: { action: 'GET' } },
    { id: 'getEntries', match: { action: 'GET', type: 'entry' } },
    {
      id: 'getEntry',
      match: { action: 'GET', type: 'entry', scope: 'member' },
    },
    {
      id: 'getAuthorEntries',
      match: { action: 'GET', type: 'entry', params: { author: true } },
    },
    {
      id: 'getSecret',
      match: { action: 'GET', type: 'entry', conditions: [secretCondition] },
    },
    { id: 'incoming', match: { action: 'SET', incoming: true } },
    { id: 'setAll', match: { action: 'SET', scope: 'all' } },
  ]
  const actions: [Parameters<Service['endpointFromAction']>[0], boolean][] = [
    [{ type: 'GET', payload: { type: 'user' } }, false],
    [{ type: 'GET', payload: { type: 'entry' } }, false],
    [{ type: 'GET', payload: { type: 'entry', id: 'ent1' } }, false],
    [{ type: 'GET', payload: { type: 'entry', author: 'johnf' } }, false],
    [{ type: 'GET', payload: { type: 'entry', source: 'hidden' } }, false],
    [{ type: 'SET', payload: { type: 'entry' } }, true],
    [{ type: 'SET', payload: { type: 'entry' } }, false],
    [{ type: 'DELETE', payload: { type: 'entry' } }, false],
  ]
  const service = new Service(
    { id: 'entries', transporter: 'http', endpoints: endpointDefs },
    {
      mapTransform,
      mapOptions: createMapOptions(
        new Map(),
        definitions.mutations,
        resources.transformers,
        definitions.dictionaries,
      ),
      schemas: new Map(),
      ...jsonResources,
    },
  )
  const expected = [
    'getAll',
    'getEntries',
    'getEntry',
    'getAuthorEntries',
    'getSecret',
    'incoming',
    'setAll',
    undefined,
  ]

  const match = createEndpointMatcher(endpointDefs, definitions, resources)
  const ret = await Promise.all(
    actions.map(
      async ([action, isIncoming]) => (await match(action, isIncoming))?.id,
    ),
  )
  const retFromService = await Promise.all(
    actions.map(
      async ([action, isIncoming]) =>
        (await service.endpointFromAction(action, isIncoming))?.id,
    ),
  )

  assert.deepEqual(ret, expected)
  assert.deepEqual(retFromService, expected)
})
