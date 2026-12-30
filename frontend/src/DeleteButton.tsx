import { useState } from 'react'
import { useQuestion, type Question } from './question.tsx'

type Props = {
  label: string
  /** For screen readers, when the label alone does not say what is deleted. */
  name?: string
  question: Omit<Question, 'danger'>
  onDelete: () => Promise<void>
}

/** Asks before deleting, and says if it did not work. */
function DeleteButton({ label, name, question, onDelete }: Props) {
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [ask, asked] = useQuestion()

  async function click() {
    if (!(await ask({ ...question, danger: true }))) return
    setDeleting(true)
    setError('')
    try {
      await onDelete()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <button type="button" className="danger" aria-label={name} disabled={deleting} onClick={click}>
        {label}
      </button>
      {asked}
      {error && <p role="alert">{error}</p>}
    </>
  )
}

export default DeleteButton
