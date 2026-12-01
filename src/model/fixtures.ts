import { addNode, connectPicture } from './graph';
import type { Edge, NodeId, PictureType, Project } from './types';

// For tests: a new picture node put on a wire, fed by what fed the wire (both inputs, for mix and switch).
export function onWire(p: Project, edge: Edge, type: PictureType): { project: Project; id: NodeId } {
  const prev = p.nodes[edge.to].inputs[edge.index];
  const { project, id } = addNode(p, type, 0, 0);
  const fed = project.nodes[id].inputs.reduce((q, _, index) => (prev ? connectPicture(q, prev, { to: id, index }) : q), project);
  return { project: connectPicture(fed, id, edge), id };
}
