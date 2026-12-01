import { Col, Flex, Row, Typography } from 'antd';
import {
  useBrands,
  useDeleteBrand,
  useDeleteDepartment,
  useDepartments,
  useSaveBrand,
  useSaveDepartment,
} from '../api/hooks';
import { CatalogCard } from '../components/CatalogCard';

export function DepartmentsBrandsPage() {
  const departments = useDepartments();
  const brands = useBrands();
  const saveDepartment = useSaveDepartment();
  const saveBrand = useSaveBrand();
  const deleteDepartment = useDeleteDepartment();
  const deleteBrand = useDeleteBrand();

  return (
    <Flex vertical gap={16}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        Departments & Brands
      </Typography.Title>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <CatalogCard
            title="Departments"
            singular="department"
            items={departments.data ?? []}
            loading={departments.isLoading}
            onSave={saveDepartment.mutateAsync}
            onDelete={deleteDepartment.mutateAsync}
          />
        </Col>
        <Col xs={24} xl={12}>
          <CatalogCard
            title="Brands"
            singular="brand"
            items={brands.data ?? []}
            loading={brands.isLoading}
            onSave={saveBrand.mutateAsync}
            onDelete={deleteBrand.mutateAsync}
          />
        </Col>
      </Row>
    </Flex>
  );
}
