import { View } from 'react-native'
import { outcomeFields, planFeedback, type OutcomeFields, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { Choices, Field, Label, styles } from '../ui'
import { PlanCount } from './TrainingPlanEditor'

export function TrainingPlanResult({ plan, value, onChange, skipNotice }: {
  plan: TrainingPlan; value: OutcomeFields; onChange: (next: OutcomeFields, valid: boolean) => void
  skipNotice?: string
}) {
  const parsed = outcomeFields.safeParse(value)
  function edit(patch: OutcomeFields) {
    const next = { ...value, ...patch }
    onChange(next, outcomeFields.safeParse(next).success)
  }
  const hasCounts = value.attempts !== undefined || value.successfulAttempts !== undefined
  const skip = value.userFeedback === '没做' && !!skipNotice
  return (
    <View style={styles.stack}>
      <Label size={14} muted>怎么算达标：{plan.successCriteria}。没数球就留空。</Label>
      {!skip && (value.userFeedback !== '没做' || hasCounts) &&
        <View style={styles.row}>
          <PlanCount label="实际总球数" optional value={value.attempts} change={attempts => edit({ attempts })} />
          <PlanCount label="达标球数" optional value={value.successfulAttempts}
            change={successfulAttempts => edit({ successfulAttempts })} />
        </View>}
      <View>
        <Label size={14} muted>这组练法对你有帮助吗？</Label>
        <Choices options={planFeedback} value={value.userFeedback}
          onChange={result => edit({ userFeedback: value.userFeedback === result ? undefined : result })} />
      </View>
      {skipNotice && <View accessibilityRole={skip ? 'alert' : undefined}><Label size={14} muted={!skip}>{skipNotice}</Label></View>}
      {!skip && <Field label="练后备注" placeholder="选填，例如：击球时还赶吗？" multiline maxLength={500}
        style={{ minHeight: 76, lineHeight: 23 }} value={value.userNotes ?? ''} onChangeText={userNotes => edit({ userNotes })} />}
      {!skip && !parsed.success && (hasCounts || !!value.userNotes) &&
        <View accessibilityRole="alert"><Label size={14}>{parsed.error.issues[0].message}</Label></View>}
    </View>
  )
}
