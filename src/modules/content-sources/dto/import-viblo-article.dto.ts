import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';

export class ImportVibloArticleDto {
	@ApiProperty({
		example: '13VM9B15VY7',
		description: 'Viblo article ID returned by the preview endpoint.',
	})
	@IsString()
	@Matches(/^[a-zA-Z0-9]{11}$/)
	externalId: string;

	@ApiProperty({
		example:
			'https://viblo.asia/p/trien-khai-rag-tren-cloud-server-13VM9B15VY7',
	})
	@IsString()
	@MaxLength(2048)
	articleUrl: string;
}
