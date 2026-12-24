import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ParsedProduct } from './interfaces/parsed-product.interface.js';

interface GeminiResponse {
  candidates?: {
    content?: {
      parts?: { text?: string }[];
    };
  }[];
}

interface CategoryOption {
  id: string;
  name: string;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly apiKey: string | undefined;
  private readonly model: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.apiKey = this.config.get<string>('GEMINI_API_KEY')?.trim() || undefined;
    this.model =
      this.config.get<string>('GEMINI_MODEL') ?? 'gemini-3.1-flash-lite';
  }

  async parseProduct(text: string): Promise<ParsedProduct> {
    if (!this.apiKey) {
      throw new BadGatewayException('GEMINI_API_KEY belum diset di server');
    }

    const categories = await this.prisma.category.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });

    const categoryList =
      categories.length > 0
        ? categories.map((c) => c.name).join(', ')
        : '(belum ada kategori di database)';

    const systemPrompt = `Kamu adalah asisten yang mengubah kalimat bebas berbahasa Indonesia menjadi data produk inventaris toko terstruktur.
Kategori yang tersedia saat ini: ${categoryList}.
Jika kalimat menyebut kategori yang cocok dengan salah satu kategori di atas, isi "categoryName" dengan nama kategori tersebut persis. Jika tidak cocok, isi "categoryName" dengan nama kategori yang paling relevan atau null.
Balas HANYA dengan JSON valid, tanpa markdown atau teks lain, dengan bentuk persis:
{"name": string, "sku": string atau null, "description": string atau null, "price": integer >= 0 atau null, "stock": integer >= 0 atau null, "minStock": integer >= 0 atau null, "categoryName": string atau null}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        }),
      });
    } catch (err) {
      this.logger.error(
        'Gagal menghubungi Gemini API',
        err instanceof Error ? err.stack : String(err),
      );
      throw new BadGatewayException('Gagal menghubungi layanan AI');
    }

    if (!response.ok) {
      this.logger.error(`Gemini API merespons status ${response.status}`);
      throw new BadGatewayException(
        'Layanan AI sedang bermasalah, coba lagi nanti',
      );
    }

    const body = (await response.json()) as GeminiResponse;
    const rawContent = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawContent) {
      throw new BadGatewayException('Layanan AI tidak mengembalikan hasil');
    }

    return this.normalize(rawContent, text, categories);
  }

  /**
   * JSON mode menjamin SINTAKS valid, bukan SEMANTIK.
   * Setiap field divalidasi ulang secara eksplisit dan memiliki fallback aman.
   */
  private normalize(
    rawContent: string,
    fallbackText: string,
    categories: CategoryOption[],
  ): ParsedProduct {
    let parsed: Record<string, unknown>;
    try {
      const cleaned = rawContent
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/, '');
      parsed = JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      this.logger.warn(`Gemini membalas JSON tidak valid: ${rawContent}`);
      throw new BadGatewayException(
        'Layanan AI membalas format yang tidak terduga',
      );
    }

    const name =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? parsed.name.trim().slice(0, 200)
        : fallbackText.trim().slice(0, 200);

    const sku =
      typeof parsed.sku === 'string' && parsed.sku.trim().length > 0
        ? parsed.sku.trim().slice(0, 50)
        : undefined;

    const description =
      typeof parsed.description === 'string' &&
      parsed.description.trim().length > 0
        ? parsed.description.trim().slice(0, 2000)
        : undefined;

    const toNonNegativeInt = (v: unknown): number | undefined => {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        return Math.round(v);
      }
      return undefined;
    };

    const price = toNonNegativeInt(parsed.price);
    const stock = toNonNegativeInt(parsed.stock);
    const minStock = toNonNegativeInt(parsed.minStock);

    let categoryId: string | undefined;
    let suggestedCategoryName: string | undefined;
    if (
      typeof parsed.categoryName === 'string' &&
      parsed.categoryName.trim().length > 0
    ) {
      const target = parsed.categoryName.trim();
      const matched = categories.find(
        (c) => c.name.toLowerCase() === target.toLowerCase(),
      );
      if (matched) {
        categoryId = matched.id;
      } else {
        suggestedCategoryName = target;
      }
    }

    return {
      name,
      sku,
      description,
      price,
      stock,
      minStock,
      categoryId,
      suggestedCategoryName,
    };
  }
}
