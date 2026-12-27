import { useState } from 'react'
import { View } from 'react-native'
import { trainingPlan, type TrainingPlan } from '@afterswing/core/coaching/trainingPlan.ts'
import { cameraAngle, cameraLabels, contextLabels, trainingContext } from '@afterswing/core/training/visual.ts'
import { Button, Field, Label, styles } from '../ui'
import { Row } from '../ui/Sections'

export function PlanCount({ label, value, change, optional }: {
  label: string; value?: number; change: (n?: number) => void; optional?: boolean
}) {
  return (
    <View style={{ flex: 1, minWidth: 86, gap: 4 }}>
      <Label size={14} muted>{label}</Label>
      <Field label={label} keyboardType="number-pad" maxLength={4} placeholder={optional ? '未记' : '请填写'}
        value={value?.toString() ?? ''} onChangeText={s => {
          if (/^\d*$/.test(s)) change(s ? Number(s) : undefined)
        }} />
    </View>
  )
}

export function TrainingPlanEditor({ plan, onChange }: {
  plan: TrainingPlan; onChange: (next: TrainingPlan, valid: boolean) => void
}) {
  const [more, expand] = useState(false)
  const parsed = trainingPlan.safeParse(plan)
  function edit(patch: Partial<TrainingPlan>) {
    const next = { ...plan, ...patch }
    onChange(next, trainingPlan.safeParse(next).success)
  }
  function field(key: 'objective' | 'cue' | 'instruction' | 'successCriteria' | 'verificationMethod', label: string,
    maxLength: number, multiline = false) {
    return (
      <View style={{ gap: 4 }}>
        <Label size={14} muted>{label}</Label>
        <Field label={label} value={plan[key]} maxLength={maxLength} multiline={multiline}
          style={multiline && { minHeight: 76, lineHeight: 23 }} onChangeText={text => edit({ [key]: text })} />
      </View>
    )
  }
  return (
    <View style={styles.stack}>
      {field('objective', '技术目标', 80)}
      <View>
        <Label size={14} muted>训练情境</Label>
        <View style={styles.row}>
          {trainingContext.options.map(k => (
            <Button key={k} title={contextLabels[k]} active={k === plan.context} onPress={() => edit({ context: k })} />
          ))}
        </View>
      </View>
      <View style={styles.row}>
        <PlanCount label="组数" value={plan.sets || undefined} change={sets => edit({ sets: sets ?? 0 })} />
        <PlanCount label="每组球数" value={plan.ballsPerSet || undefined}
          change={balls => edit({ ballsPerSet: balls ?? 0 })} />
      </View>
      {field('cue', '场上口令', 120)}
      {field('successCriteria', '达标标准', 120, true)}
      <Row title="练法与复测" expanded={more} onPress={() => expand(!more)}
        detail={more ? undefined : `${plan.instruction}\n${cameraLabels[plan.cameraAngle]} · ${plan.verificationMethod}`} />
      {more && <>
        {field('instruction', '具体练法', 240, true)}
        <View>
          <Label size={14} muted>复测机位</Label>
          <View style={styles.row}>
            {cameraAngle.options.map(k => (
              <Button key={k} title={cameraLabels[k]} active={k === plan.cameraAngle} onPress={() => edit({ cameraAngle: k })} />
            ))}
          </View>
        </View>
        {field('verificationMethod', '复测方式', 160, true)}
      </>}
      {!parsed.success && <View accessibilityRole="alert"><Label size={14}>{parsed.error.issues[0].message}</Label></View>}
    </View>
  )
}
