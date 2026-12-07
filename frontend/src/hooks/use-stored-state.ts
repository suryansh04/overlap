import { useEffect, useState } from 'react'

// Like useState, but the value is saved in the browser, so it is still there after a reload.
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
