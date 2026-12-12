import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './Button';
import { HeroCard } from './HeroCard';
import { SourceTag } from './SourceTag';

describe('HeroCard', () => {
  it('là vùng có tên, nền cobalt và class on-cobalt cho viền focus trắng', () => {
    render(
      <HeroCard
        label="Bài gốc · threshold"
        source={<SourceTag source="garmin" detail="06:12" onCobalt />}
        title="3 × 1,6 km · khoảng 55 phút"
        value="4:12–4:20"
        unit="pace / km"
      >
        <Button variant="inverse" href="/workout">
          Chi tiết bài
        </Button>
      </HeroCard>,
    );
    const region = screen.getByRole('region', { name: 'Bài gốc · threshold' });
    expect(region).toHaveClass('on-cobalt', 'bg-cobalt', 'text-on-tint');
    expect(
      screen.getByRole('heading', { name: '3 × 1,6 km · khoảng 55 phút' }),
    ).toBeInTheDocument();
    expect(screen.getByText('4:12–4:20')).toHaveClass('tabular-nums');
    expect(screen.getByText('pace / km')).toHaveClass('bg-on-tint', 'text-cobalt');
    expect(screen.getByText('Garmin · 06:12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Chi tiết bài' })).toBeInTheDocument();
  });
});
