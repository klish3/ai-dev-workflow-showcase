export function parse(data: any) {
  return JSON.parse(data);
}

export const queue: any[] = [];

export function cast(value: unknown) {
  return (value as any).name;
}
