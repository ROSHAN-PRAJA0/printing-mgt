import { describe, expect, it, vi } from 'vitest'
import { ApiClient } from '../../src/api/client'
import { createHttpRepository } from '../../src/api/httpRepository'
import { ApiError } from '../../src/domain/errors'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('ApiClient and HttpRepository integration', () => {
  it('unwraps successful ApiResponse envelopes and sends JSON payloads', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ success: true, data: { id: 'cust-1' } }),
    )
    const client = new ApiClient({ baseUrl: 'https://printflow.test/api/v1', fetchImpl: fetchMock })
    const repo = createHttpRepository(client)

    const createdId = await repo.execute('admin-1', {
      type: 'customer',
      data: { name: 'Ravi', mobile: '9876543210', company: 'PrintCo', address: '' },
    })

    expect(createdId).toBe('cust-1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://printflow.test/api/v1/customers')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      name: 'Ravi',
      mobile: '9876543210',
      company: 'PrintCo',
      address: '',
    })
  })

  it('maps API error responses to typed ApiError instances', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          success: false,
          code: 'INVALID_STATUS_TRANSITION',
          message: 'Job must be started before marking ready.',
        },
        409,
      ),
    )
    const client = new ApiClient({ baseUrl: '/api/v1', fetchImpl: fetchMock })
    const repo = createHttpRepository(client)

    await expect(
      repo.execute('ws-1', { type: 'job', jobId: 'job-1', action: 'ready' }),
    ).rejects.toThrow(ApiError)
  })

  it('routes order assignment, payment, and public tracking to the correct REST endpoints', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'job-1' } }))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { id: 'pay-1' } }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            number: 'PF-00001',
            createdAt: '2026-01-01T00:00:00Z',
            dueDate: '',
            status: 'ASSIGNED',
            items: [],
            milestones: {},
            shop: { name: 'PrintFlow', phone: '9999999999', email: 'a@b.com', address: '' },
          },
        }),
      )

    const repo = createHttpRepository(new ApiClient({ baseUrl: '/api/v1', fetchImpl: fetchMock }))

    await repo.execute('admin-1', {
      type: 'assign',
      jobId: 'job-1',
      workshopId: 'ws-2',
      reason: 'Capacity',
      restart: false,
    })
    await repo.execute('admin-1', {
      type: 'payment',
      orderId: 'ord-1',
      key: 'k1',
      amount: 500,
      method: 'UPI',
      reference: 'TXN123',
    })
    const tracking = await repo.track('abc-token')

    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/jobs/job-1/assign')
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/orders/ord-1/payments')
    expect(fetchMock.mock.calls[2][0]).toBe('/api/v1/public/track/abc-token')
    expect(tracking?.number).toBe('PF-00001')
  })
})
