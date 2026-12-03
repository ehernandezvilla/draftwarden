import { pb } from './pocketbase'

export async function login(email: string, password: string) {
  await pb.collection('editors').authWithPassword(email, password)
}

export function logout() {
  pb.authStore.clear()
}

export function isLoggedIn() {
  return pb.authStore.isValid
}
