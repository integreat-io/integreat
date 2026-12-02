import Instance from './Instance.js'
import mergeDefinitions from './utils/mergeDefinitions.js'
import mergeResources from './utils/mergeResources.js'
import type { Definitions, Resources, Middleware } from './types.js'

export * as authenticators from './authenticators/index.js'
export * as middleware from './middleware/index.js'
export { createAction } from './utils/action.js'
export { default as createEndpointMatcher } from './createEndpointMatcher.js'
export const transformers = {} // We don't have any built-in transformers right now, but we might in the future

export type { Transformer, AsyncTransformer } from 'map-transform/types.js'
export type { TransformDefinition } from 'map-transform/typesNext.js'
export { IdentType } from './types.js'
export type {
  Action,
  Payload,
  Meta,
  Response,
  Paging,
  Headers,
  Ident,
  Dispatch,
  TypedData,
  Reference,
  Transporter,
  AuthenticateExternal,
  Adapter,
  Connection,
  ActionHandler,
  ActionHandlerResources,
  HandlerDispatch,
  SetProgress,
  Authenticator,
  GenerateUnique,
} from './types.js'
export type {
  Authentication,
  AuthOptions,
  AuthDef,
  ServiceDef,
  ServiceOptions,
  EndpointDef,
  MatchObject,
} from './service/types.js'
export type { JobDef, JobStepDef } from './jobs/types.js'
export type { Instance, Definitions, Resources, Middleware }

export default {
  /**
   * Create a new instance of Integreat.
   */
  create(
    definitions: Definitions,
    resources: Resources,
    middlewareForDispatch?: Middleware[],
    middlewareForService?: Middleware[],
  ) {
    return new Instance(
      definitions,
      resources,
      middlewareForDispatch,
      middlewareForService,
    )
  },

  mergeDefinitions,
  mergeResources,
}
