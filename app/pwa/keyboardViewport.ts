/** iOS overlays the visual viewport; Android may resize the layout viewport
 * as well. A pinch zoom is not a keyboard event. */
export function keyboardOccludesViewport(editing:boolean,scale:number,layoutHeight:number,visualHeight:number,restingHeight:number) {
  return editing && scale < 1.05 &&
    Math.max(layoutHeight-visualHeight,restingHeight-Math.min(layoutHeight,visualHeight)) > 150;
}
