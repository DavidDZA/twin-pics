/** `recognize` hors de l'interface : les visages sont confiés une fois, puis chaque réponse de l'utilisateur relance le calcul. */
import { Grouper, recognize, type FaceInfo, type FaceTag, type Person } from './recognize';

let faces: FaceInfo[] = [];
let grouping = new Grouper(faces);

export type PeopleRequest = { type: 'faces'; faces: FaceInfo[] } | { type: 'run'; id: number; people: Person[]; tags: Map<string, FaceTag> };

self.onmessage = (e: MessageEvent<PeopleRequest>) => {
  if (e.data.type === 'faces') {
    faces = e.data.faces;
    grouping = new Grouper(faces);
  } else self.postMessage({ id: e.data.id, result: recognize(faces, e.data.people, e.data.tags, grouping) });
};
