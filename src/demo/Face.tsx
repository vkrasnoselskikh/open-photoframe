import type { Person } from '../domain/types';
import { DemoFace } from './art';
import { demoLooks } from './people';

export function Face({ person, small }: { person: Person; small?: boolean }) {
  return (
    <span className={small ? 'face small' : 'face'} aria-hidden="true">
      {demoLooks[person.id] ? <DemoFace id={person.id} /> : <span className="initial">{person.name?.[0] ?? '?'}</span>}
    </span>
  );
}
