import { useState } from 'react'

export function useStoredState<Value extends string>(
  storageKey: string,
  isAllowedValue: (savedValue: string) => savedValue is Value,
  readDefaultValue: () => Value,
) {
  const [value, setValue] = useState<Value>(() => {
    const savedValue = localStorage.getItem(storageKey)
    return savedValue !== null && isAllowedValue(savedValue) ? savedValue : readDefaultValue()
  })

  function setAndStoreValue(newValue: Value) {
    localStorage.setItem(storageKey, newValue)
    setValue(newValue)
  }

  return [value, setAndStoreValue] as const
}
