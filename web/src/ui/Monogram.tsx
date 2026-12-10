type Props = {
  company: string
  size?: number
  provider?: string | null
}

export function Monogram({ company, size = 28, provider }: Props) {
  const letters = (company || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')

  return (
    <span
      className="ui-monogram"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.38)),
      }}
      title={provider ? `${company} · LLM: ${provider}` : company}
    >
      {letters || '?'}
      {provider && (
        <span
          className="ui-provider-dot"
          title={`Provider: ${provider}`}
          aria-label={`Active provider ${provider}`}
        />
      )}
    </span>
  )
}
