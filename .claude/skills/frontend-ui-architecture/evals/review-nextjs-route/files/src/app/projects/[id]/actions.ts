"use server";

const API = process.env.INTERNAL_API_URL!;
const TOKEN = process.env.INTERNAL_API_TOKEN!;

export async function getProject(id: string) {
  const res = await fetch(`${API}/projects/${id}`, { headers: { authorization: `Bearer ${TOKEN}` } });
  return res.json(); // returns the full project row, including billing fields
}

export async function deleteProject(id: string) {
  await fetch(`${API}/projects/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${TOKEN}` } });
}
