import { useEffect, useState } from 'react'
import { api } from '../api.ts'
import { useToast } from '../toast.ts'
import SettingsEditModal from './SettingsEditModal.tsx'

type Rule = { days: number[]; start: string; end: string; lunch_start: string; lunch_end: string; overlap: 'split' | 'single' | 'full' }

const DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const TIMES = [['start', 'Início'], ['end', 'Fim'], ['lunch_start', 'Almoço de'], ['lunch_end', 'Almoço até']] as const

/** Quando o tempo das tarefas conta, e o que fazer com duas da mesma pessoa ao mesmo tempo. */
export default function WorkTimeModal({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [saved, setSaved] = useState<Rule>()
  const [form, setForm] = useState<Rule>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<Rule>('/work-time').then((rule) => { setSaved(rule); setForm(rule) }).catch((e: Error) => setError(e.message))
  }, [])

  async function save() {
    setError(null)
    setSaving(true)
    try {
      await api('/work-time', 'PUT', form)
      toast('Tempo de trabalho salvo.')
      onClose()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsEditModal title="Tempo de trabalho" description="O tempo das tarefas só conta dentro deste expediente. A mudança vale daqui para frente."
      wide dirty={JSON.stringify(form) !== JSON.stringify(saved)} saving={saving} error={error} canSave={!!form?.days.length}
      onSave={() => void save()} onClose={onClose}>
      {form && (
        <div className="work-time">
          <fieldset className="work-days">
            <legend>Dias</legend>
            {DAYS.map((name, day) => (
              <label key={name}><input type="checkbox" checked={form.days.includes(day)}
                onChange={() => setForm({ ...form, days: form.days.includes(day) ? form.days.filter((d) => d !== day) : [...form.days, day].sort() })} />{name}</label>
            ))}
          </fieldset>
          <div className="settings-grid settings-grid-two">
            {TIMES.map(([key, label]) => (
              <label key={key} className="field">{label}<input className="input" type="time" required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
            ))}
          </div>
          <label className="field">Duas tarefas da mesma pessoa ao mesmo tempo
            <select className="input" value={form.overlap} onChange={(e) => setForm({ ...form, overlap: e.target.value as Rule['overlap'] })}>
              <option value="split">Dividir o tempo entre elas</option>
              <option value="single">Contar só a última iniciada</option>
              <option value="full">Contar inteiro em cada uma</option>
            </select>
          </label>
        </div>
      )}
    </SettingsEditModal>
  )
}
