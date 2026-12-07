import { useEffect, useState } from 'react'

export function useStoredState<Value extends string>(
  storageKey: string,
  isAllowedValue: (savedValue: string) => savedValue is Value,
  readDefaultValue: () => Value,
) {
  const [value, setValue] = useState<Value>(() => {
    const savedValue = localStorage.getItem(storageKey)
    return savedValue !== null && isAllowedValue(savedValue) ? savedValue : readDefaultValue()
  })

  useEffect(() => {
    localStorage.setItem(storageKey, value)
  }, [storageKey, value])

  return [value, setValue] as const
}
