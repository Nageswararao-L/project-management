import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { CatalogItem } from '@pm/shared';
import { QueryFailedError, Repository } from 'typeorm';
import { BrandEntity } from './brand.entity';
import { DepartmentEntity } from './department.entity';
import { CatalogDto } from './dto/catalog.dto';

/** SQL Server error numbers: duplicate key in a unique index; FOREIGN KEY conflict. */
const DUPLICATE_KEY = [2601, 2627];
const FOREIGN_KEY_CONFLICT = 547;

function sqlErrorNumber(error: unknown): number | undefined {
  return error instanceof QueryFailedError
    ? (error.driverError as { number?: number }).number
    : undefined;
}

interface CatalogKind {
  /** "Department" or "Brand". */
  label: string;
  /** Counts the projects that use the item aliased `c`. */
  usageSql: string;
  /** Second sentence of the message refusing to delete an item in use. */
  inUseHint: string;
}

type RawItem = { id: number; name: string; projectCount: number };

/**
 * A list of names projects refer to (departments, brands). Names are unique
 * ignoring upper/lower case; an item is deleted only while no project uses it.
 */
export abstract class CatalogService {
  protected constructor(
    private readonly items: Repository<DepartmentEntity | BrandEntity>,
    private readonly kind: CatalogKind,
  ) {}

  async findAll(): Promise<CatalogItem[]> {
    const rows = await this.itemsQuery()
      .orderBy('c.name', 'ASC')
      .getRawMany<RawItem>();
    return rows.map(toCatalogItem);
  }

  async findOne(id: number): Promise<CatalogItem> {
    const row = await this.itemsQuery()
      .where('c.id = :id', { id })
      .getRawOne<RawItem>();
    if (!row) throw this.notFound(id);
    return toCatalogItem(row);
  }

  async create(dto: CatalogDto): Promise<CatalogItem> {
    await this.assertNameFree(dto.name);
    const saved = await this.saveName(this.items.create({ name: dto.name }));
    return this.findOne(saved.id);
  }

  async update(id: number, dto: CatalogDto): Promise<CatalogItem> {
    const item = await this.items.findOneBy({ id });
    if (!item) throw this.notFound(id);
    await this.assertNameFree(dto.name, id);
    item.name = dto.name;
    await this.saveName(item);
    return this.findOne(id);
  }

  async remove(id: number): Promise<void> {
    const { projectCount } = await this.findOne(id);
    if (projectCount > 0) throw this.inUse(projectCount);
    try {
      await this.items.delete({ id });
    } catch (error) {
      // A project started using it after the count above.
      if (sqlErrorNumber(error) !== FOREIGN_KEY_CONFLICT) throw error;
      throw this.inUse((await this.findOne(id)).projectCount);
    }
  }

  private itemsQuery() {
    return this.items
      .createQueryBuilder('c')
      .select('c.id', 'id')
      .addSelect('c.name', 'name')
      .addSelect(`(${this.kind.usageSql})`, 'projectCount');
  }

  private async assertNameFree(name: string, exceptId?: number) {
    const qb = this.items
      .createQueryBuilder('c')
      .where('LOWER(c.name) = LOWER(:name)', { name });
    if (exceptId) qb.andWhere('c.id <> :exceptId', { exceptId });
    if (await qb.getExists()) throw this.duplicate(name);
  }

  /** Saves `item`; the unique index catches a duplicate saved since the check. */
  private async saveName(item: DepartmentEntity | BrandEntity) {
    try {
      return await this.items.save(item);
    } catch (error) {
      const number = sqlErrorNumber(error);
      if (number !== undefined && DUPLICATE_KEY.includes(number)) {
        throw this.duplicate(item.name);
      }
      throw error;
    }
  }

  private notFound(id: number) {
    return new NotFoundException(`${this.kind.label} #${id} not found`);
  }

  private duplicate(name: string) {
    return new BadRequestException(
      `A ${this.kind.label.toLowerCase()} named "${name}" already exists.`,
    );
  }

  private inUse(projectCount: number) {
    return new BadRequestException(
      `This ${this.kind.label.toLowerCase()} is used by ${projectCount} project(s). ${this.kind.inUseHint}`,
    );
  }
}

function toCatalogItem(row: RawItem): CatalogItem {
  return {
    id: Number(row.id),
    name: row.name,
    projectCount: Number(row.projectCount),
  };
}

@Injectable()
export class DepartmentsService extends CatalogService {
  constructor(
    @InjectRepository(DepartmentEntity) items: Repository<DepartmentEntity>,
  ) {
    super(items, {
      label: 'Department',
      usageSql: 'SELECT COUNT(*) FROM projects u WHERE u.departmentId = c.id',
      inUseHint: 'Move them to another department first.',
    });
  }
}

@Injectable()
export class BrandsService extends CatalogService {
  constructor(@InjectRepository(BrandEntity) items: Repository<BrandEntity>) {
    super(items, {
      label: 'Brand',
      usageSql: 'SELECT COUNT(*) FROM project_brands u WHERE u.brandId = c.id',
      inUseHint: 'Remove it from those projects first.',
    });
  }
}
