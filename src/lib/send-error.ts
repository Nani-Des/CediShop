/** An SMS or email provider said no. `status` is its HTTP status. */
export class SendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SendError";
  }
}

/** Worth trying again: their server had a problem or was busy, or we couldn't reach it at all. */
export const isTemporary = (err: unknown) => !(err instanceof SendError) || err.status >= 500 || err.status === 429;

/** Something we have to fix ourselves, such as a wrong key or no SMS credit left. */
export const isOurProblem = (err: unknown) => err instanceof SendError && [401, 402, 403].includes(err.status);

export const MAX_ATTEMPTS = 4;
/** Minutes to wait after the 1st, 2nd and 3rd failure; null = give up. Old news helps nobody. */
export const retryDelay = (attempts: number) => [5, 20, 60][attempts - 1] ?? null;
