declare module 'virtual:sprite-pack' {
  type A = [string, number, number, number[]];
  const pack: { a: [number, number][]; s: [string[], number[], number[], A[]][]; g: [string, number][]; x: [string, number, number, string[]][] };
  export default pack;
}
