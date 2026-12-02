import defaultMapTransform from 'map-transform'
import { prepareEndpoint } from './service/Endpoint.js'
import compareEndpoints from './service/utils/compareEndpoints.js'
import isEndpointMatch from './service/utils/isEndpointMatch.js'
import createMapOptions from './utils/createMapOptions.js'
import type { EndpointDef } from './service/types.js'
import type {
  Action,
  Definitions,
  MapOptions,
  MapTransform,
  Resources,
} from './types.js'

export type MatcherDefinitions = Pick<
  Definitions,
  'mutations' | 'dictionaries' | 'nonvalues'
>
export type MatcherResources = Pick<Resources, 'transformers' | 'mapTransform'>

interface PreparedMatcher {
  endpointDef: EndpointDef
  prepared: EndpointDef
  isMatch: (action: Action, isIncoming?: boolean) => Promise<boolean>
}

const prepareMatcher =
  (mapTransform: MapTransform, mapOptions: MapOptions) =>
  (endpointDef: EndpointDef): PreparedMatcher => {
    const prepared = prepareEndpoint(endpointDef)
    return {
      endpointDef,
      prepared,
      isMatch: isEndpointMatch(prepared, mapTransform, mapOptions),
    }
  }

const compareMatchers = (a: PreparedMatcher, b: PreparedMatcher) =>
  compareEndpoints(a.prepared, b.prepared)

const findMatchingEndpoint =
  (matchers: PreparedMatcher[]) =>
  async (
    action: Action,
    isIncoming = false,
  ): Promise<EndpointDef | undefined> => {
    for (const { endpointDef, isMatch } of matchers) {
      if (await isMatch(action, isIncoming)) {
        return endpointDef
      }
    }
    return undefined
  }

/**
 * Create a function that returns the endpoint definition matching an action,
 * the same way a service would, without setting up a service. The action is
 * matched as given, before any mutation.
 */
export default function createEndpointMatcher(
  endpointDefs: EndpointDef[],
  definitions: MatcherDefinitions = {},
  resources: MatcherResources = {},
): (action: Action, isIncoming?: boolean) => Promise<EndpointDef | undefined> {
  const mapTransform = resources.mapTransform ?? defaultMapTransform
  const mapOptions = createMapOptions(
    new Map(),
    definitions.mutations,
    resources.transformers,
    definitions.dictionaries,
    definitions.nonvalues,
  )
  const matchers = endpointDefs
    .map(prepareMatcher(mapTransform, mapOptions))
    .sort(compareMatchers)

  return findMatchingEndpoint(matchers)
}
