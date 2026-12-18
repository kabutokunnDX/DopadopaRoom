import * as THREE from 'three';

export interface LoadedTreeTemplate {
  template: THREE.Group;
  dispose: () => void;
}

export async function loadTreeSmall02Template(
  maxAnisotropy: number,
): Promise<LoadedTreeTemplate | null> {
  void maxAnisotropy;
  return null;
}
