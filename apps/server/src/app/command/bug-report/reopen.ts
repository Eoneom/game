import { Factory } from '#adapter/factory'
import { runCommand } from '#command/run'

/** Back to `open`, without any letter (slice 063 §3). */
export async function reopenBugReport({ report_id }: { report_id: string }): Promise<void> {
  return runCommand('bug-report:reopen', async () => {
    const repository = Factory.getRepository()
    const report = await repository.bug_report.get(report_id)
    await repository.bug_report.updateStatus(report.reopen())
  })
}
