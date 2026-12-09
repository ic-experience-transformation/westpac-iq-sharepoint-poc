/**
 * The one error the service distinguishes: a request the caller can fix.
 * server.mjs maps it to HTTP 400; everything else is a 500 and gets logged.
 */
export class BadRequest extends Error {
  /**
   * @param {string} message one sentence a human can act on
   * @param {string[]} [issues] one line per problem, for example "body.2: ..."
   */
  constructor(message, issues = []) {
    super(message);
    this.name = 'BadRequest';
    this.issues = issues;
  }
}

/**
 * A zod error as a BadRequest. zod's issues carry a path (["body", 2]) and a
 * message; joined they read "body.2: a body item is a string, {heading}, or {bullets}".
 */
export function badRequestFromZod(zodError, what = 'request') {
  const issues = zodError.issues.map((issue) => {
    const where = issue.path.length ? issue.path.join('.') : what;
    return `${where}: ${issue.message}`;
  });
  return new BadRequest(`invalid ${what}: ${issues.join('; ')}`, issues);
}
