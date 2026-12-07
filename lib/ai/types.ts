export type ChatBlock =
  | {
      kind: 'table'
      title?: string
      caption?: string
      columns: string[]
      rows: string[][]
    }
  | {
      kind: 'chart'
      title?: string
      type: 'bar' | 'pie'
      data: { name: string; value: number }[]
    }

export interface ChatProvenance {
  files: string[]
  rows: number
  scrapedOn: string[]
  sourceKind?: 'sqlite'
}

export interface ChatMeta {
  mode: 'model' | 'rules'
  note?: string
  provenance?: ChatProvenance
}

export interface ChatEnvelope {
  text: string
  blocks: ChatBlock[]
  meta: ChatMeta
}
