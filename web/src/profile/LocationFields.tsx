import { useEffect, useMemo, useRef, useState } from 'react'
import type { Profile, ProfileSchemaOptions } from '../api'
import { Input, Select } from '../ui'
import { Field } from './fields'
import {
  listCities,
  listCountries,
  listStates,
  resolveStateName,
  type StateOption,
} from './locationApi'

type Props = {
  profile: Profile
  options: ProfileSchemaOptions | null
  onChange: (p: Profile) => void
}

function withPersonal(profile: Profile, patch: Partial<Profile['personal']>): Profile {
  return { ...profile, personal: { ...profile.personal, ...patch } }
}

export function LocationFields({ profile, options, onChange }: Props) {
  const { country, state, city } = profile.personal
  const profileRef = useRef(profile)
  const onChangeRef = useRef(onChange)

  const [countries, setCountries] = useState<string[]>(options?.countries ?? [])
  const [states, setStates] = useState<StateOption[]>([])
  const [cities, setCities] = useState<string[]>([])
  const [loadingCountries, setLoadingCountries] = useState(true)
  const [loadingStates, setLoadingStates] = useState(false)
  const [loadingCities, setLoadingCities] = useState(false)

  useEffect(() => {
    profileRef.current = profile
    onChangeRef.current = onChange
  }, [profile, onChange])

  useEffect(() => {
    let alive = true
    setLoadingCountries(true)
    void listCountries(options?.countries ?? []).then((rows) => {
      if (!alive) return
      setCountries(rows)
      setLoadingCountries(false)
    })
    return () => {
      alive = false
    }
  }, [options?.countries])

  useEffect(() => {
    let alive = true
    if (!country) {
      queueMicrotask(() => {
        if (!alive) return
        setStates([])
        setLoadingStates(false)
      })
      return () => {
        alive = false
      }
    }
    setLoadingStates(true)
    const fallback: StateOption[] =
      country === 'United States'
        ? (options?.us_states || []).map((code) => ({ name: code, code }))
        : []
    const storedState = profileRef.current.personal.state
    void listStates(country, fallback).then((rows) => {
      if (!alive) return
      setStates(rows)
      setLoadingStates(false)
      const resolved = resolveStateName(storedState, rows)
      if (resolved && resolved !== storedState) {
        onChangeRef.current(withPersonal(profileRef.current, { state: resolved }))
      }
    })
    return () => {
      alive = false
    }
  }, [country, options?.us_states])

  useEffect(() => {
    let alive = true
    if (!country || !state) {
      queueMicrotask(() => {
        if (!alive) return
        setCities([])
        setLoadingCities(false)
      })
      return () => {
        alive = false
      }
    }
    setLoadingCities(true)
    void listCities(country, state).then((rows) => {
      if (!alive) return
      setCities(rows)
      setLoadingCities(false)
    })
    return () => {
      alive = false
    }
  }, [country, state])

  const countryOpts = useMemo(
    () => countries.map((c) => ({ value: c, label: c })),
    [countries],
  )
  const stateOpts = useMemo(() => {
    const base = states.map((s) => ({
      value: s.name,
      label: s.code ? `${s.name} (${s.code})` : s.name,
    }))
    if (state && !base.some((o) => o.value === state)) {
      return [{ value: state, label: state }, ...base]
    }
    return base
  }, [states, state])
  const cityOpts = useMemo(() => {
    const base = cities.map((c) => ({ value: c, label: c }))
    if (city && !base.some((o) => o.value === city)) {
      return [{ value: city, label: city }, ...base]
    }
    return base
  }, [cities, city])

  return (
    <>
      <Field label="Country">
        <Select
          aria-label="Country"
          value={country}
          options={countryOpts}
          loading={loadingCountries && countryOpts.length === 0}
          placeholder="Select country"
          maxVisible={6}
          onChange={(next) =>
            onChange(withPersonal(profile, { country: next, state: '', city: '' }))
          }
        />
      </Field>
      <Field label="State / province / region">
        <Select
          aria-label="State or province"
          value={state}
          options={stateOpts}
          loading={loadingStates}
          disabled={!country}
          placeholder={country ? 'Select state / region' : 'Pick a country first'}
          emptyLabel={loadingStates ? 'Loading…' : 'No regions listed — type later via import'}
          maxVisible={6}
          onChange={(next) => onChange(withPersonal(profile, { state: next, city: '' }))}
        />
      </Field>
      <Field label="City">
        <Select
          aria-label="City"
          value={city}
          options={cityOpts}
          loading={loadingCities}
          disabled={!country || !state}
          placeholder={state ? 'Select city' : 'Pick a state first'}
          emptyLabel={loadingCities ? 'Loading…' : 'No cities listed for this region'}
          maxVisible={6}
          searchable
          onChange={(next) => onChange(withPersonal(profile, { city: next }))}
        />
      </Field>
      <Field label="ZIP / postal">
        <Input
          value={profile.personal.zip_code}
          onChange={(e) => onChange(withPersonal(profile, { zip_code: e.target.value }))}
        />
      </Field>
      <Field label="Street address" wide>
        <Input
          value={profile.personal.address}
          onChange={(e) => onChange(withPersonal(profile, { address: e.target.value }))}
        />
      </Field>
    </>
  )
}
