export type Entity = number;

/** Jeton de composant typé : `const Health = defineComponent<{ hp: number }>("health")`. */
export interface ComponentType<T> {
  readonly name: string;
  readonly __type?: T;
}

export function defineComponent<T>(name: string): ComponentType<T> {
  return { name };
}

export interface System {
  readonly name: string;
  /** Appelé à pas fixe (physique, gameplay). */
  fixedUpdate?(world: World, dt: number): void;
  /** Appelé une fois par image (animations, effets, caméra). */
  update?(world: World, dt: number): void;
}

/**
 * ECS minimal et lisible : stockage par composant (Map), requêtes par intersection
 * en partant du plus petit ensemble. Suffisant pour des milliers d'entités sur mobile.
 */
export class World {
  private nextId: Entity = 1;
  private alive = new Set<Entity>();
  private stores = new Map<string, Map<Entity, unknown>>();
  private systems: System[] = [];
  private pendingDestroy: Entity[] = [];

  create(): Entity {
    const id = this.nextId++;
    this.alive.add(id);
    return id;
  }

  /** Destruction différée à la fin de la mise à jour pour ne pas casser les itérations. */
  destroy(entity: Entity): void {
    this.pendingDestroy.push(entity);
  }

  isAlive(entity: Entity): boolean {
    return this.alive.has(entity);
  }

  get count(): number {
    return this.alive.size;
  }

  add<T>(entity: Entity, type: ComponentType<T>, data: T): T {
    let store = this.stores.get(type.name);
    if (!store) {
      store = new Map();
      this.stores.set(type.name, store);
    }
    store.set(entity, data);
    return data;
  }

  get<T>(entity: Entity, type: ComponentType<T>): T | undefined {
    return this.stores.get(type.name)?.get(entity) as T | undefined;
  }

  has(entity: Entity, type: ComponentType<unknown>): boolean {
    return this.stores.get(type.name)?.has(entity) ?? false;
  }

  remove(entity: Entity, type: ComponentType<unknown>): void {
    this.stores.get(type.name)?.delete(entity);
  }

  *query(...types: ComponentType<unknown>[]): Generator<Entity> {
    if (types.length === 0) {
      yield* this.alive;
      return;
    }
    const stores = types.map((t) => this.stores.get(t.name));
    if (stores.some((s) => !s)) return;
    const sorted = (stores as Map<Entity, unknown>[]).sort((a, b) => a.size - b.size);
    const [smallest, ...rest] = sorted;
    for (const entity of [...smallest!.keys()]) {
      if (this.alive.has(entity) && rest.every((s) => s.has(entity))) yield entity;
    }
  }

  addSystem(system: System): this {
    this.systems.push(system);
    return this;
  }

  removeSystem(name: string): void {
    this.systems = this.systems.filter((s) => s.name !== name);
  }

  fixedUpdate(dt: number): void {
    for (const s of this.systems) s.fixedUpdate?.(this, dt);
    this.flush();
  }

  update(dt: number): void {
    for (const s of this.systems) s.update?.(this, dt);
    this.flush();
  }

  /** Exécute les destructions en attente. Les hooks `onDestroy` permettent de libérer GPU/physique. */
  flush(): void {
    while (this.pendingDestroy.length) {
      const entity = this.pendingDestroy.pop()!;
      if (!this.alive.delete(entity)) continue;
      for (const hook of this.destroyHooks) hook(entity);
      for (const store of this.stores.values()) store.delete(entity);
    }
  }

  private destroyHooks: ((entity: Entity) => void)[] = [];
  onDestroy(hook: (entity: Entity) => void): () => void {
    this.destroyHooks.push(hook);
    return () => {
      this.destroyHooks = this.destroyHooks.filter((h) => h !== hook);
    };
  }

  clear(): void {
    for (const entity of this.alive) this.pendingDestroy.push(entity);
    this.flush();
  }
}
