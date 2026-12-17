import { activeJobs, dateKey, hash, hashPassword, id, orderStatus, orderTotal, token } from '../../domain/rules'
import { defaultDemoPassword, methods, type Customer, type Job, type Order, type State, type Status, type Workshop } from '../../domain/models'

import { demoArtwork } from './artwork'

const products = ['Glosign Board', 'Flex', 'Vinyl', 'Frosted Vinyl', 'Oneway', 'Clear Vinyl', 'Eco Solvent Print', 'Standy', 'Canvas']
const businesses = ['Sharma Enterprises', 'Patel Retail', 'Mehta Sports Club', 'Rao Interiors', 'Verma Caterers', 'Agarwal Textiles', 'Kapoor Events', 'Singh Motors', 'Das Media', 'Iyer Academy', 'Joshi Hardware', 'Jain Fashions', 'Nair Hospitality', 'Kulkarni Stores', 'Reddy Foods', 'Shah Jewellers', 'Sethi Properties', 'Gupta Opticals', 'Pillai Studio', 'Yadav Logistics']
const names = ['Anil Sharma', 'Neha Patel', 'Rohan Mehta', 'Divya Rao', 'Vikram Verma', 'Aditi Agarwal', 'Tanya Kapoor', 'Aman Singh', 'Riya Das', 'Kiran Iyer', 'Nikhil Joshi', 'Mansi Jain', 'Arun Nair', 'Priya Kulkarni', 'Ananya Reddy', 'Dev Shah', 'Kabir Sethi', 'Sneha Gupta', 'Arjun Pillai', 'Nisha Yadav']
const day = 86400000
export async function seed(): Promise<State> {
  const today = Date.now()
  const customers: Customer[] = names.map((name, index) => ({ id: id(), name, company: businesses[index], mobile: String(9876501000 + index), address: ['Shivaji Nagar, Pune', 'Camp, Pune', 'Kothrud, Pune', 'Baner, Pune'][index % 4] }))
  const workshops: Workshop[] = ['Apex Print Works', 'Metro Flex Studio', 'Precision Signage', 'Colourline Graphics', 'Pixel Print House'].map((name, index) => ({
    id: id(), name, contact: ['Raj Malhotra', 'Sana Khan', 'Kunal Desai', 'Pooja Shah', 'Aditya Bose'][index], mobile: String(9876510201 + index),
    email: 'workshop' + (index + 1) + '@printflow.demo', address: 'Pune, Maharashtra', active: true,
  }))
  const initialHash = await hashPassword(defaultDemoPassword)
  const data: State = {
    nextOrder: 141, customers, workshops, orders: [], payments: [], history: [], notices: [], requests: {},
    users: [{ id: id(), name: 'Shiva Radium & Digital', email: 'shivaradiumunr@gmail.com', password: initialHash, role: 'admin', demo: true },
      ...workshops.map(workshop => ({ id: id(), name: workshop.contact, email: workshop.email, password: initialHash, role: 'workshop' as const, workshopId: workshop.id, demo: true }))],
    settings: { name: 'Shiva Radium & Digital', phone: '9860008462', email: 'shivaradiumunr@gmail.com', address: 'Shop No.4, Ground Floor, Bk No.855, Kestral Pride, Hiraghat, Ulhasnagar-421 003.', products },
  }
  const admin = data.users[0]
  for (let index = 0; index < 40; index++) {
    const number = 'PF-' + String(101 + index).padStart(5, '0')
    const createdAt = new Date(today - (39 - index) * day / 2 - 7200000).toISOString()
    const statuses: Status[][] = [['PENDING', 'PENDING'], ['ASSIGNED', 'PENDING'], ['WORKING', 'ASSIGNED'], ['READY', 'READY'], ['PICKED_UP', 'PICKED_UP'], ['CANCELLED', 'CANCELLED'], ['READY', 'WORKING']]
    const target = statuses[index % statuses.length]
    const ordersToken = token()
    const order: Order = { id: id(), number, customerId: customers[index % 20].id, createdAt,
      dueDate: dateKey(new Date(Date.parse(createdAt) + (index % 6 + 2) * day)),
      token: ordersToken, tokenHash: await hash(ordersToken), version: 1, nextJob: 3, jobs: [],
      ...(target[0] === 'PICKED_UP' ? { pickedUpAt: new Date(Date.parse(createdAt) + 5400000).toISOString(), pickedUpBy: admin.id } : {}),
    }
    data.history.push({ id: id(), orderId: order.id, at: createdAt, actor: admin.name, action: 'Order created', to: 'PENDING' })
    order.jobs = target.map((status, slot): Job => {
      const workshop = workshops[(index + slot) % workshops.length]
      const product = products[(index + slot * 2) % products.length]
      const workshopId = status === 'PENDING' || status === 'CANCELLED' ? '' : workshop.id
      const startedAt = ['WORKING', 'READY', 'PICKED_UP'].includes(status) ? new Date(Date.parse(createdAt) + 900000).toISOString() : undefined
      const readyAt = ['READY', 'PICKED_UP'].includes(status) ? new Date(Date.parse(createdAt) + 3600000).toISOString() : undefined
      const job: Job = {
        id: id(), number: number + '-0' + (slot + 1), product, width: 4 + index % 8, height: 3 + slot, unit: 'ft', quantity: 1 + index % 5,
        material: slot ? 'Matt finish' : '280 GSM', pricing: index % 4 === 0 ? 'fixed' : 'area', billingUnit: 'ft', rate: index % 4 === 0 ? 900 + index * 35 : 12 + index % 11, workshopRate: index % 4 === 0 ? 500 + index * 20 : 7 + index % 5,
        instructions: slot ? 'Check crop marks before printing.' : 'Match colour to the supplied artwork.', workshopId, status, startedAt, readyAt, files: [],
      }
      if (index % 3 === 0 || index > 35) job.files.push({ id: id(), name: product.toLowerCase().replaceAll(' ', '-') + '.png', size: demoArtwork[(index + slot) % 4].size, type: 'image/png', uploadedAt: createdAt, seed: (index + slot) % 4 })
      const history = (action: string, at: string, from: Status, to: Status) => data.history.push({ id: id(), orderId: order.id, jobId: job.id, actor: admin.name, action, at, from, to, workshopId })
      if (workshopId) {
        history('Workshop assigned', createdAt, 'PENDING', 'ASSIGNED')
        if (status !== 'PICKED_UP') data.notices.push({ id: id(), recipient: workshopId, at: createdAt, message: job.number + ' was assigned to your workshop.', href: '/workshop/jobs/' + job.id })
      }
      if (startedAt) history('Production started', startedAt, 'ASSIGNED', 'WORKING')
      if (readyAt) history('Job ready', readyAt, 'WORKING', 'READY')
      if (status === 'PICKED_UP') history('Pickup confirmed', order.pickedUpAt!, 'READY', 'PICKED_UP')
      if (status === 'CANCELLED') history('Job cancelled', createdAt, 'PENDING', 'CANCELLED')
      return job
    })
    const status = orderStatus(order)
    if (status !== 'PENDING') data.history.push({ id: id(), orderId: order.id, actor: admin.name, at: order.pickedUpAt ?? activeJobs(order).map(job => job.readyAt ?? job.startedAt ?? createdAt).sort().at(-1) ?? createdAt, action: 'Order status updated', from: 'PENDING', to: status })
    data.orders.push(order)
    if (status === 'READY') data.notices.push({ id: id(), recipient: 'admin', at: createdAt, message: number + ' is ready for pickup.', href: '/admin/orders/' + order.id })
    const total = orderTotal(order)
    const amount = index % 4 === 0 ? total : index % 4 === 1 || status === 'PICKED_UP' ? Math.round(total / 3) : 0
    if (amount > 0) data.payments.push({ id: id(), orderId: order.id, amount, method: methods[index % 3], reference: '', actor: admin.name, at: createdAt })
  }
  return data
}

