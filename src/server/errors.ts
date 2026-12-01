/** An error with an HTTP status that route() turns into `{ error: { code, message } }`. */
export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}
