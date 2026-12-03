export type GenericResponse<T> = SuccessResponse<T> | ErrorResponse

export interface SuccessResponse<T> {
  status: 'ok'
  data?: T
}

export interface ErrorResponse {
  status: 'nok'
  error_code: string
  /** A short machine reason for some known errors, e.g. `movement:control-not-allowed` (slice 068). */
  detail?: string
}
