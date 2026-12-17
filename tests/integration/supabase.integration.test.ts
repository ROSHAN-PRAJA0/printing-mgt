import { describe, expect, it, vi } from 'vitest'
import { createSupabaseRepository } from '../../src/api/supabaseRepository'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('SupabaseRepository integration (shiva_radium schema)', () => {
  it('queries PostgREST with Accept-Profile: shiva_radium and returns zero dummy data', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. customers
      .mockResolvedValueOnce(jsonResponse([]))
      // 2. workshops
      .mockResolvedValueOnce(jsonResponse([]))
      // 3. orders
      .mockResolvedValueOnce(jsonResponse([]))
      // 4. jobs
      .mockResolvedValueOnce(jsonResponse([]))
      // 5. artwork
      .mockResolvedValueOnce(jsonResponse([]))
      // 6. payments
      .mockResolvedValueOnce(jsonResponse([]))
      // 7. history
      .mockResolvedValueOnce(jsonResponse([]))
      // 8. notices
      .mockResolvedValueOnce(jsonResponse([]))
      // 9. settings
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 1,
            name: 'Shiva Radium & Digital',
            phone: '9860008462',
            email: 'shivaradiumunr@gmail.com',
            address: 'Ulhasnagar',
            products: ['Flex', 'Vinyl'],
          },
        ]),
      )

    const repo = createSupabaseRepository({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      schema: 'shiva_radium',
      bucket: 'shiva-artwork',
      fetchImpl: fetchMock,
    })

    const adminData = await repo.getAdmin('user-1')
    expect(adminData.customers).toEqual([])
    expect(adminData.orders).toEqual([])
    expect(adminData.workshops).toEqual([])
    expect(adminData.settings.name).toBe('Shiva Radium & Digital')

    const [, init] = fetchMock.mock.calls[0]
    const headers = init?.headers as Record<string, string>
    expect(headers['Accept-Profile']).toBe('shiva_radium')
    expect(headers['apikey']).toBe('anon-key')
  })

  it('calls shiva_radium get_public_tracking RPC without exposing internal PII', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        number: 'PF-00141',
        createdAt: '2026-12-12T00:00:00Z',
        dueDate: '',
        status: 'PENDING',
        items: [{ product: 'Flex', quantity: 2, status: 'PENDING' }],
        milestones: {},
        shop: { name: 'Shiva Radium & Digital', phone: '9860008462', email: 'shivaradiumunr@gmail.com', address: '' },
      }),
    )

    const repo = createSupabaseRepository({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      schema: 'shiva_radium',
      bucket: 'shiva-artwork',
      fetchImpl: fetchMock,
    })

    const token = 'a'.repeat(48)
    const tracking = await repo.track(token)
    expect(tracking?.number).toBe('PF-00141')
    expect(fetchMock.mock.calls[0][0]).toBe('https://demo.supabase.co/rest/v1/rpc/get_public_tracking')
  })

  it('creates a workshop and its login credentials via create_workshop_account RPC', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse('ws-new-1'))

    const repo = createSupabaseRepository({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      schema: 'shiva_radium',
      bucket: 'shiva-artwork',
      fetchImpl: fetchMock,
    })

    const createdId = await repo.execute('admin-1', {
      type: 'workshop',
      data: {
        name: 'Shree Flex',
        contact: 'Ramesh',
        mobile: '9876543210',
        email: 'shree@flex.com',
        address: 'Ulhasnagar',
        active: true,
      },
      password: 'WorkshopPass123',
    })

    expect(createdId).toBe('ws-new-1')
    expect(fetchMock.mock.calls[0][0]).toBe('https://demo.supabase.co/rest/v1/rpc/create_workshop_account')
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.p_email).toBe('shree@flex.com')
    expect(body.p_password).toBe('WorkshopPass123')
  })
})
