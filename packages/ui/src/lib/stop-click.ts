/**
 * A click on a link that does not navigate (it opens the search drawer, for example): the link
 * is not followed, and the click stops here, before the document. The app's top loading bar
 * (story 16-02) starts from a document listener on any in-app link click, and only a navigation
 * finishes it: a click that changes no address would leave it running. Hold the click with this,
 * never with `preventDefault` alone.
 */
export function stopClick(event: { preventDefault(): void; nativeEvent?: Event }): void {
  event.preventDefault();
  event.nativeEvent?.stopImmediatePropagation();
}
