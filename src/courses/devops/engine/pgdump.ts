// What pg_dump writes and what psql makes of it when restoring (Stage 3, Labs 3.3 / 3.4 and Chaos 3.3).
// The simulated database has one table, `orders`; a dump is plain SQL text, so `gunzip -c dump.sql.gz | psql` really rebuilds it.
import { ORDERS } from './app'
import type { World } from './world'

/** Does database `db` currently hold the orders table? */
export function hasOrders(w: World, db: string): boolean {
  const pg = w.x.pg
  if (db === 'shopdb') return pg.tablesCreated && !pg.ordersDropped
  return !!pg.orderDbs?.includes(db)
}

export function addOrdersTo(w: World, db: string) {
  const pg = w.x.pg
  if (db === 'shopdb') { pg.tablesCreated = true; pg.ordersDropped = false } else pg.orderDbs = [...new Set([...(pg.orderDbs ?? []), db])]
}

export function dropOrdersFrom(w: World, db: string) {
  const pg = w.x.pg
  if (db === 'shopdb') pg.ordersDropped = true; else pg.orderDbs = (pg.orderDbs ?? []).filter((d) => d !== db)
}

const HEAD = [
  '--', '-- PostgreSQL database dump', '--', '',
  '-- Dumped from database version 14.13 (Ubuntu 14.13-0ubuntu0.22.04.1)', '-- Dumped by pg_dump version 14.13 (Ubuntu 14.13-0ubuntu0.22.04.1)', '',
  'SET statement_timeout = 0;', 'SET lock_timeout = 0;', 'SET client_encoding = \'UTF8\';', '',
]

export function dumpText(w: World, db: string): string {
  const out = [...HEAD]
  if (hasOrders(w, db)) {
    out.push('SET default_tablespace = \'\';', '', '--', '-- Name: orders; Type: TABLE; Schema: public; Owner: shopuser', '--', '',
      'CREATE TABLE public.orders (', '    id integer NOT NULL,', '    customer text,', '    item text,', '    qty integer,', '    total numeric(10,2)', ');', '',
      'ALTER TABLE public.orders OWNER TO shopuser;', '',
      'COPY public.orders (id, customer, item, qty, total) FROM stdin;',
      ...ORDERS.map((o) => `${o.id}\t${o.customer}\t${o.item}\t${o.qty}\t${o.total.toFixed(2)}`), '\\.', '',
      'ALTER TABLE ONLY public.orders', '    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);', '')
  }
  out.push('--', '-- PostgreSQL database dump complete', '--', '')
  return out.join('\n')
}

/** Replays dump text into database `db`. Returns the psql-style result lines, in order. */
export function restoreDump(w: World, db: string, text: string): { out: string[]; err: string[] } {
  const out: string[] = [], err: string[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l || l.startsWith('--')) continue
    if (/^SET\b/i.test(l)) { out.push('SET'); continue }
    if (/^CREATE TABLE (public\.)?orders\b/i.test(l)) {
      while (i < lines.length && !lines[i].includes(');')) i++
      if (hasOrders(w, db)) err.push('ERROR:  relation "orders" already exists'); else { addOrdersTo(w, db); out.push('CREATE TABLE') }
      continue
    }
    if (/^ALTER TABLE .*OWNER/i.test(l)) { out.push('ALTER TABLE'); continue }
    if (/^COPY (public\.)?orders\b/i.test(l)) {
      let n = 0
      while (++i < lines.length && lines[i] !== '\\.') n++
      if (hasOrders(w, db) && err.some((e) => /already exists/.test(e))) { err.push('ERROR:  duplicate key value violates unique constraint "orders_pkey"', 'DETAIL:  Key (id)=(1) already exists.', 'CONTEXT:  COPY orders, line 1'); continue }
      out.push(`COPY ${n}`); continue
    }
    if (/^ALTER TABLE ONLY/i.test(l)) { while (i < lines.length && !lines[i].includes(';')) i++; out.push('ALTER TABLE'); continue }
  }
  return { out, err }
}
