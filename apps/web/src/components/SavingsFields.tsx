import type { SavingsFigures } from '@pm/shared';
import { Col, Divider, Form, InputNumber, Row } from 'antd';
import type { ReactNode } from 'react';

/** Largest values the API's `decimal(10,2)` hours and `decimal(14,2)` money columns hold. */
const MAX_HOURS = 99999999.99;
const MAX_MONEY = 999999999999.99;

interface FieldProps {
  name: keyof SavingsFigures;
  label: string;
  tooltip: string;
  max: number;
  prefix?: ReactNode;
  suffix?: ReactNode;
}

function FigureField({
  name,
  label,
  tooltip,
  max,
  prefix,
  suffix,
}: FieldProps) {
  return (
    <Form.Item name={name} label={label} tooltip={tooltip}>
      <InputNumber
        min={0}
        max={max}
        precision={2}
        prefix={prefix}
        suffix={suffix}
        style={{ width: '100%' }}
      />
    </Form.Item>
  );
}

/**
 * The four savings figures of the project form; all optional. Labels stay short
 * so they fit on one line and the inputs of a row line up; units are in the inputs.
 */
export function SavingsFields() {
  return (
    <>
      <Divider titlePlacement="start">Savings</Divider>
      <Row gutter={16}>
        <Col span={12}>
          <FigureField
            name="manualHoursPerMonth"
            label="Manual hours"
            tooltip="Hours the work takes by hand, before the system"
            max={MAX_HOURS}
            suffix="h / month"
          />
        </Col>
        <Col span={12}>
          <FigureField
            name="systemHoursPerMonth"
            label="System hours"
            tooltip="Hours the work still takes with the system"
            max={MAX_HOURS}
            suffix="h / month"
          />
        </Col>
      </Row>
      <Row gutter={16}>
        <Col span={12}>
          <FigureField
            name="costPerHour"
            label="Cost per hour"
            tooltip="What one hour of staff time costs"
            max={MAX_MONEY}
            prefix="$"
          />
        </Col>
        <Col span={12}>
          <FigureField
            name="systemCostPerMonth"
            label="System cost"
            tooltip="Running cost of the system (licence, server, support). Blank counts as 0."
            max={MAX_MONEY}
            prefix="$"
            suffix="/ month"
          />
        </Col>
      </Row>
    </>
  );
}
