import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import type { Mock } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AiService } from './ai.service.js';

describe('AiService', () => {
  let service: AiService;
  let prisma: { category: { findMany: Mock } };
  let configValues: Record<string, string | undefined>;
  let fetchMock: Mock;

  async function buildService() {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => configValues[key],
          },
        },
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    return module.get<AiService>(AiService);
  }

  beforeEach(async () => {
    prisma = {
      category: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'cat-1', name: 'Minuman' },
          { id: 'cat-2', name: 'Makanan' },
        ]),
      },
    };
    configValues = {
      GEMINI_API_KEY: 'test-gemini-key',
      GEMINI_MODEL: 'gemini-3.1-flash-lite',
    };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = await buildService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('melempar BadGatewayException bila GEMINI_API_KEY belum diset', async () => {
    configValues.GEMINI_API_KEY = undefined;
    const noKeyService = await buildService();

    await expect(noKeyService.parseProduct('Teh Botol 5000')).rejects.toThrow(
      BadGatewayException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mem-parsing respons Gemini & mencocokkan categoryId dari database', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      name: 'Indomie Goreng',
                      sku: 'IND-01',
                      description: 'Mie instan goreng',
                      price: 3500,
                      stock: 40,
                      minStock: 10,
                      categoryName: 'makanan',
                    }),
                  },
                ],
              },
            },
          ],
        }),
    });

    const result = await service.parseProduct(
      'Tambah Indomie Goreng SKU IND-01 harga 3500 stok 40 kategori Makanan',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('gemini-3.1-flash-lite:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-gemini-key',
    );
    expect(result).toEqual({
      name: 'Indomie Goreng',
      sku: 'IND-01',
      description: 'Mie instan goreng',
      price: 3500,
      stock: 40,
      minStock: 10,
      categoryId: 'cat-2',
      suggestedCategoryName: undefined,
    });
  });

  it('menormalisasi nilai tidak valid (harga negatif, kategori tidak ada) dengan aman', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      name: '',
                      price: -500,
                      stock: 'bukan angka',
                      categoryName: 'Elektronik',
                    }),
                  },
                ],
              },
            },
          ],
        }),
    });

    const result = await service.parseProduct('Lampu LED 12W');

    expect(result).toEqual({
      name: 'Lampu LED 12W',
      sku: undefined,
      description: undefined,
      price: undefined,
      stock: undefined,
      minStock: undefined,
      categoryId: undefined,
      suggestedCategoryName: 'Elektronik',
    });
  });

  it('melempar BadGatewayException saat Gemini merespons status non-OK', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });

    await expect(service.parseProduct('Teh Botol 5000')).rejects.toThrow(
      BadGatewayException,
    );
  });
});
