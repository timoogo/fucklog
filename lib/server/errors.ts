/** Business errors of the server services (cases, organisations), mapped to messages by each channel. */
export type CaseErrorCode = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_TRANSITION' | 'INCOMPLETE_CASE' | 'UNSUPPORTED_FILE' | 'FILE_TOO_LARGE' | 'CONFLICT'
export type CaseErrorDetail = { field?: string; message: string }

export class CaseServiceError extends Error {
  constructor(readonly code: CaseErrorCode, message: string, readonly details: CaseErrorDetail[] = []) {
    super(message)
    this.name = 'CaseServiceError'
  }
}

/** Who performs the operation. `isAdmin` grants moderation rights; agent channels always pass `false`. */
export type Actor = { userId: number; isAdmin: boolean }
