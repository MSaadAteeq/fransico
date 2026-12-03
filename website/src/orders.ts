import { api } from './api'

export type OrderItem = {
  itemId: string
  name: string
  imagePath: string
  qty: number
  price: number
}

export type Order = {
  id: string
  orderNumber: number
  customerName: string
  items: OrderItem[]
  description: string
  extra: number
  subtotal: number
  tax: number
  total: number
  status: 'open' | 'done'
  payment: 'unpaid' | 'cash' | 'card'
  invoiceNumber: number | null
  createdAt: string
  doneAt: string | null
  paidAt: string | null
}

export type OrderList = {
  orders: Order[]
  openCount: number
}

export type OrderFilter = 'open' | 'paid' | 'all'

export function loadOrders(status: OrderFilter, quiet = false): Promise<OrderList> {
  return api<OrderList>(`/api/orders?status=${status}`, {}, quiet)
}

export function createOrder(input: {
  customerName: string
  description: string
  extra: string
  items: { itemId: string; qty: number }[]
}): Promise<Order> {
  return api<Order>('/api/orders', { method: 'POST', body: JSON.stringify(input) })
}

export function payOrder(id: string, payment: 'cash' | 'card'): Promise<Order> {
  return api<Order>(`/api/orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ payment }),
  })
}

export function removeOrder(id: string): Promise<void> {
  return api<void>(`/api/orders/${id}`, { method: 'DELETE' })
}
