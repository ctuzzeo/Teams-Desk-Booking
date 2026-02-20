// src/api/desks.js
export async function fetchDesks() {
  const res = await fetch('/api/desks', {
    credentials: 'include', // so it sends cookies/headers if you have auth
  });
  if (!res.ok) throw new Error('Failed to fetch desks');
  return res.json();
}
