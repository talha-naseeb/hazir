import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { UpdateEmployeeDto, UpdateMyProfileDto } from './employees.dto';

describe('profile DTO validation', () => {
  it('rejects garbage name/phone/avatar in UpdateMyProfileDto', async () => {
    const dto = plainToInstance(UpdateMyProfileDto, {
      fullName: 'Sara123',
      phone: 'abc',
      avatarUrl: 'javascript:alert(1)',
    });
    const errors = await validate(dto);
    expect(errors.map((e) => e.property).sort()).toEqual([
      'avatarUrl',
      'fullName',
      'phone',
    ]);
  });

  it('accepts valid name, Saudi phone and jpeg data URI', async () => {
    const dto = plainToInstance(UpdateMyProfileDto, {
      fullName: 'Sara Alotaibi',
      phone: '+966 50 482 9104',
      avatarUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects invalid phone in admin UpdateEmployeeDto', async () => {
    const dto = plainToInstance(UpdateEmployeeDto, { phone: 'call-me' });
    const errors = await validate(dto);
    expect(errors.map((e) => e.property)).toEqual(['phone']);
  });
});
