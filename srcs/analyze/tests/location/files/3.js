// Une classe exportée : sa référence est posée directement sous le programme.
export class Redirector {
  start() {
    this.go(document.location.hash.substring(1));
  }

  go(target) {
    window.location.replace(target);
  }
}
