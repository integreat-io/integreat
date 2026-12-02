import debugLib from 'debug'
import {
  isOkStatus,
  isErrorResponse,
  isNotNullOrUndefined,
  isDuplicate,
} from './is.js'
import type { Response } from '../types.js'

const debug = debugLib('great')

const extractErrorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : undefined

/**
 * Create an error response.
 */
export function createErrorResponse(
  error: unknown,
  origin?: string,
  status = 'error',
  reason?: string,
): Response {
  const message = extractErrorMessage(error)
  return {
    status,
    ...(isOkStatus(status)
      ? { warning: message }
      : { error: message ?? 'Unknown error' }),
    ...(reason ? { reason } : {}),
    ...(origin ? { origin } : {}),
  }
}

export function createUnknownServiceError(
  type: string | string[] | undefined,
  serviceId: string | undefined,
  actionType: string,
): Response {
  const error = serviceId
    ? `Service with id '${serviceId || '<not set>'}' does not exist`
    : `No service exists for type '${type || '<not set>'}'`
  debug(`${actionType}: ${error}`)
  return createErrorResponse(error, `handler:${actionType}`)
}

export function createNoEndpointError(
  actionType: string,
  endpointId: string | undefined,
  serviceId: string | undefined,
  origin: string,
): Response {
  const endpoint = endpointId ? `endpoint with id '${endpointId}'` : 'endpoint'
  return createErrorResponse(
    `No ${endpoint} matching ${actionType} request to service '${serviceId}'.`,
    origin,
    'badrequest',
  )
}

const getCombinedStatus = (responses: Response[]) =>
  responses
    .map((response) => response.status)
    .reduce((combined, status) => (combined === status ? combined : 'error'))

function getCombinedErrors(responses: Response[]) {
  const errors = responses
    .filter((response) => response.error || isErrorResponse(response))
    .map((response) => `[${response.status}] ${response.error}`)
    .filter(isDuplicate)
  return errors.join(' | ') // Note: When we have only one error, we might want to return it without the [status] prefix, but it's ok for now.
}

const getCombinedWarnings = (responses: Response[]) =>
  responses
    .map((response) => response.warning)
    .filter(isNotNullOrUndefined)
    .filter(isDuplicate)
    .join(' | ')

function getCombinedOrigins(responses: Response[]) {
  const origins = responses
    .map((response) => response.origin)
    .filter(isNotNullOrUndefined)
    .filter(isDuplicate)
  return origins.length === 1 ? origins[0] : undefined
}

/**
 * Combine several error responses into one.
 */
export function combineResponses(responses: Response[]) {
  responses = responses.filter(isNotNullOrUndefined)
  if (responses.length < 2) {
    return responses[0] // Will yield undefined if no responses
  } else {
    const status = getCombinedStatus(responses)
    const error = getCombinedErrors(responses)
    const warning = getCombinedWarnings(responses)
    const origin = getCombinedOrigins(responses)
    return {
      status,
      ...(error && { error }),
      ...(warning && { warning }),
      ...(origin && { origin }),
    }
  }
}

const generateOrigin = (
  origin: string,
  responseOrigin: string | undefined,
  doPrefix: boolean,
) =>
  responseOrigin
    ? doPrefix && origin !== responseOrigin // Don't prefix an origin with itself
      ? `${origin}:${responseOrigin}` // Prefix existing origin
      : responseOrigin // Keep existing origin as-is
    : origin

/**
 * Set the given origin on a response if the response status is not ok and there
 * is not an origin already specified.
 * If `doPrefix` is true, any existing origin will be prefixed with the given
 * origin.
 */
export const setOrigin = (
  response: Response,
  origin: string,
  doPrefix = false,
) =>
  (typeof response.status !== 'string' && !response.error) ||
  response.status === 'ok' ||
  response.status === 'queued'
    ? response
    : {
        ...response,
        origin: generateOrigin(origin, response.origin, doPrefix),
      }
