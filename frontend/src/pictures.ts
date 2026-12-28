import { createContext } from 'react'

/** Foto por nome de pessoa; quem nao tem fica com as iniciais. */
export const Pictures = createContext<Record<string, string>>({})
