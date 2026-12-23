import { execa, type Options } from 'execa'

/**
 * Run a command without a shell and stop it after `timeoutMs`; the error then
 * has `timedOut: true`. Used instead of execa's own `timeout`, which keeps its
 * timer running when the command does not exist, so the CLI printed its error
 * and then stayed open until the time was up.
 */
export async function execWithTimeout(
  command: string,
  args: string[],
  timeoutMs: number,
  options: Options = {}
): Promise<{ stdout: string; exitCode: number }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const { stdout, exitCode } = await execa(command, args, {
      ...options,
      shell: false,
      signal: controller.signal,
    })
    return { stdout: String(stdout ?? ''), exitCode }
  } catch (error) {
    if (controller.signal.aborted) throw Object.assign(error as Error, { timedOut: true })
    throw error
  } finally {
    clearTimeout(timer)
  }
}
