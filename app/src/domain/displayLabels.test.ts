import { describe, expect, it } from 'vitest';
import { activityTypeLabel, roleLabel } from './displayLabels';
import { ROLES } from './permissions';
import { actorLabel, CAREERS_ACTOR, SOURCE_CAREERS, SOURCE_CV_UPLOAD, SOURCE_MANUAL, SOURCE_REFERRAL, SOURCE_TALENT_POOL, SOURCE_ULTRA_UPLOAD, sourceLabel } from './sources';

describe('sourceLabel / actorLabel', () => {
  it('keeps the stored text in English', () => {
    for (const s of [SOURCE_CAREERS, SOURCE_CV_UPLOAD, SOURCE_ULTRA_UPLOAD, SOURCE_TALENT_POOL, SOURCE_MANUAL, SOURCE_REFERRAL, CAREERS_ACTOR]) {
      expect(sourceLabel(s, 'en')).toBe(s);
    }
  });

  it('translates the known sources and the careers actor in Vietnamese', () => {
    expect(sourceLabel(SOURCE_ULTRA_UPLOAD, 'vi')).toBe('Tải CV hàng loạt');
    expect(sourceLabel(SOURCE_CV_UPLOAD, 'vi')).toBe('Tải lên CV');
    expect(sourceLabel(SOURCE_CAREERS, 'vi')).toBe('Trang tuyển dụng');
    expect(sourceLabel(SOURCE_TALENT_POOL, 'vi')).toBe('Kho nhân tài');
    expect(sourceLabel(SOURCE_MANUAL, 'vi')).toBe('Thêm thủ công');
    expect(sourceLabel(SOURCE_REFERRAL, 'vi')).toBe('Giới thiệu');
    expect(actorLabel(CAREERS_ACTOR, 'vi')).toBe('Trang tuyển dụng');
  });

  it('leaves campaign names, free text, people and empty values alone', () => {
    expect(sourceLabel('Tet Hiring 2027', 'vi')).toBe('Tet Hiring 2027');
    expect(actorLabel('Tiên Nguyễn', 'vi')).toBe('Tiên Nguyễn');
    expect(sourceLabel(undefined, 'vi')).toBe('');
    expect(sourceLabel('', 'vi')).toBe('');
  });
});

describe('roleLabel', () => {
  it('shows the stored role in English, legacy names included', () => {
    for (const r of ROLES) expect(roleLabel(r, 'en')).toBe(r);
    expect(roleLabel('Admin', 'en')).toBe('Admin');
  });

  it('translates every role in Vietnamese, legacy names by the role they stand for', () => {
    expect(ROLES.map((r) => roleLabel(r, 'vi'))).toEqual([
      'Quản trị hệ thống', 'Trưởng nhóm tuyển dụng', 'Chuyên viên tuyển dụng', 'Quản lý tuyển dụng', 'Người phỏng vấn', 'Ứng viên',
    ]);
    expect(roleLabel('Admin', 'vi')).toBe('Trưởng nhóm tuyển dụng');
    expect(roleLabel('User', 'vi')).toBe('Chuyên viên tuyển dụng');
    expect(roleLabel('Guest', 'vi')).toBe('Guest');
  });
});

describe('activityTypeLabel', () => {
  it('reads as the raw type in English and as a Vietnamese label in Vietnamese', () => {
    expect(activityTypeLabel('candidate_created', 'en')).toBe('candidate created');
    expect(activityTypeLabel('pii_revealed', 'en')).toBe('pii revealed');
    expect(activityTypeLabel('candidate_created', 'vi')).toBe('Tạo hồ sơ ứng viên');
    expect(activityTypeLabel('stage_changed', 'vi')).toBe('Đổi bước');
  });
});
