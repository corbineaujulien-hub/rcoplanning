// Suite du lot 4 : un produit dans un seul camion, garanti par la base.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { alreadyLoadedMessage, keepFirstTruckPerElement, parseAlreadyLoadedError } from '@/utils/truckElements';

describe('Message « produit déjà chargé »', () => {
  it('nomme le camion pour un produit', () => {
    expect(alreadyLoadedMessage(1, ['12'])).toBe('Produit non ajouté : il est déjà chargé dans le camion 12');
  });
  it('liste les camions pour plusieurs produits, sans répétition', () => {
    expect(alreadyLoadedMessage(3, ['12', '14', '12']))
      .toBe('3 produits non ajoutés : ils sont déjà chargés dans un autre camion (12, 14)');
  });
  it('le refus de la base donne le même message que le contrôle de l\'application', () => {
    const refused = parseAlreadyLoadedError({
      message: 'PRODUCT_ALREADY_LOADED',
      details: JSON.stringify([{ element_id: 'e1', truck_id: 't1', truck_number: '12' }]),
    });
    expect(refused).toEqual({ count: 1, truckNumbers: ['12'] });
    expect(alreadyLoadedMessage(refused!.count, refused!.truckNumbers)).toBe(alreadyLoadedMessage(1, ['12']));
  });
  it('ignore les autres erreurs', () => {
    expect(parseAlreadyLoadedError(null)).toBeNull();
    expect(parseAlreadyLoadedError({ message: 'permission denied', details: null })).toBeNull();
  });
});

describe('Import d\'une archive', () => {
  it('un produit en double ne reste que dans le premier camion', () => {
    expect(keepFirstTruckPerElement([['a', 'b'], ['b', 'c'], ['a', 'd', 'd']])).toEqual([['a', 'b'], ['c'], ['d']]);
  });
});

describe('Contrainte de la base : un produit dans un seul camion', () => {
  let db: PGlite;
  const P = '00000000-0000-0000-0000-000000000001';
  const T1 = '00000000-0000-0000-0000-0000000000a1';
  const T2 = '00000000-0000-0000-0000-0000000000a2';
  const linked = async () => (await db.query<{ element_id: string; truck_id: string }>(
    'select element_id, truck_id from truck_elements order by element_id')).rows.map(r => `${r.element_id}>${r.truck_id.slice(-2)}`);

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table projects (id uuid primary key);
      create table trucks (id uuid primary key, project_id uuid not null references projects(id) on delete cascade,
        number text not null default '', element_ids jsonb default '[]'::jsonb, comment text default '');
      insert into projects values ('${P}');
      insert into trucks (id, project_id, number, element_ids) values ('${T1}', '${P}', '12', '["e1","e2"]');
    `);
    await db.exec(readFileSync('drizzle/migrations/0009_unique_product_per_truck.sql', 'utf8'));
  }, 60_000);

  it('reprend les rattachements existants', async () => {
    expect(await linked()).toEqual(['e1>a1', 'e2>a1']);
  });

  it('refuse un produit déjà chargé dans un autre camion, en nommant ce camion', async () => {
    const error = await db.query(`insert into trucks (id, project_id, number, element_ids) values ('${T2}', '${P}', '14', '["e3","e1"]')`)
      .then(() => null, e => e);
    expect(error.message).toContain('PRODUCT_ALREADY_LOADED');
    expect(parseAlreadyLoadedError({ message: error.message, details: error.detail })).toEqual({ count: 1, truckNumbers: ['12'] });
    expect((await db.query('select 1 from trucks where id = $1', [T2])).rows).toHaveLength(0);
    expect(await linked()).toEqual(['e1>a1', 'e2>a1']);
  });

  it('accepte un déplacement : retrait du premier camion puis ajout au second', async () => {
    await db.query(`insert into trucks (id, project_id, number, element_ids) values ('${T2}', '${P}', '14', '["e3"]')`);
    await expect(db.query(`update trucks set element_ids = '["e3","e1"]' where id = '${T2}'`)).rejects.toThrow('PRODUCT_ALREADY_LOADED');
    await db.query(`update trucks set element_ids = '["e2"]' where id = '${T1}'`);
    await db.query(`update trucks set element_ids = '["e3","e1"]' where id = '${T2}'`);
    expect(await linked()).toEqual(['e1>a2', 'e2>a1', 'e3>a2']);
  });

  it('une modification sans changement de produits n\'est jamais refusée', async () => {
    await db.query(`update trucks set comment = 'ok', element_ids = '["e3","e1"]' where id = '${T2}'`);
    expect(await linked()).toEqual(['e1>a2', 'e2>a1', 'e3>a2']);
  });

  it('libère les produits d\'un camion supprimé', async () => {
    await db.query(`delete from trucks where id = '${T2}'`);
    await db.query(`update trucks set element_ids = '["e2","e1"]' where id = '${T1}'`);
    expect(await linked()).toEqual(['e1>a1', 'e2>a1']);
  });
});
