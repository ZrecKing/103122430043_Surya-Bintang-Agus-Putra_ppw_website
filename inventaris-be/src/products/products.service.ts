import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { handlePrismaError } from '../common/prisma-error.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';

const DEFAULT_TAKE = 20;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(query: QueryProductDto) {
    return this.prisma.product.findMany({
      where: {
        categoryId: query.categoryId,
        name: query.search
          ? { contains: query.search, mode: 'insensitive' }
          : undefined,
        // lowStock disaring di basis data: stock <= minStock (bandingkan 2 kolom)
        stock: query.lowStock
          ? { lte: this.prisma.product.fields.minStock }
          : undefined,
      },
      include: { category: true },
      // Opsi 12.6.2: ambil kolom seperlunya. HATI-HATI: form edit di frontend
      // memakai description & categoryId, jangan dihilangkan.
      // select: {
      //   id: true, name: true, sku: true, description: true, price: true,
      //   stock: true, minStock: true, categoryId: true,
      //   createdAt: true, updatedAt: true,
      //   category: { select: { id: true, name: true } },
      // },
      orderBy: { createdAt: 'desc' },
      skip: query.skip ?? 0,
      take: query.take ?? DEFAULT_TAKE,
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: true },
    });
    if (!product) {
      throw new NotFoundException(`Produk dengan id ${id} tidak ditemukan`);
    }
    return product;
  }

  async create(dto: CreateProductDto) {
    try {
      return await this.prisma.product.create({
        data: dto,
        include: { category: true },
      });
    } catch (e) {
      handlePrismaError(e, 'Produk');
    }
  }

  async update(id: string, dto: UpdateProductDto) {
    try {
      return await this.prisma.product.update({
        where: { id },
        data: dto,
        include: { category: true },
      });
    } catch (e) {
      handlePrismaError(e, 'Produk');
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.product.delete({ where: { id } });
    } catch (e) {
      handlePrismaError(e, 'Produk');
    }
  }
}
