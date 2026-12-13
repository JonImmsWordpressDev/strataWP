/**
 * An expected, user-facing failure in a bake command.
 */
export class BakeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BakeError'
  }
}
