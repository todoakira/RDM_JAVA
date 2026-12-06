CREATE PROCEDURE RMS_ITEMCHEST_USEITEM
	@GameID varchar(14),
	@WindowKind	int,
	@WindowIndex int

AS
set nocount on

begin transaction RMS_ITEMCHEST_USEITEM

	DECLARE @ChestID	INT
	DECLARE @ItemKind	INT
	DECLARE @ItemIndex	INT
	DECLARE @ChestNumber CHAR(29)

	SELECT TOP 1 @ChestID = ID,@ItemKind=ItemKind,@ItemIndex=ItemIndex,@ChestNumber=ChestNumber FROM tblItemChestList8 with (TABLOCKX) WHERE GameID='' ORDER BY ID
	IF @ChestID > 0 
	BEGIN
		DELETE tblSpecialItem8 WHERE ID in (SELECT tmp 1 ID FROM tblSpecialItem8 WHERE ItemKind = 6 AND ItemIndex = 213 AND Position = 1 AND GameID = @GameID AND WindowKind = @WindowKind AND WindowIndex = @WindowIndex)
		IF @@ROWCOUNT > 0 and @@ERROR = 0
		BEGIN
			UPDATE tblItemChestList8 SET GameID=@GameID,UseTime=Getdate() WHERE ID=@ChestID

			DECLARE @GiftItemText	varchar(50)
			SET @GiftItemText = '0:'+CAST(@ItemKind  As varchar)+'-'+CAST(@ItemIndex  As varchar)+'/1.'
			DECLARE @MailContent	varchar(1000)
			SET @MailContent = '안녕하세요. 레드문입니다.

당신이 열어본 보물상자에는 어떤 보물이 있나요?
보물이란 자신이 가장 필요로 하는 것입니다.
설사 본인이 필요없는 것이라 할지라도 실망하지 말고
필요한 사람에게 베풀줄 아는 미덕도 필요할 것입니다.
보물 상자를 열었을때 잠깐이라도 기쁨을 줄수 있는
시간을 갖었다면,그것도 하나의 보물일 것입니다.
행운은 노력하는 자에게 온다고 합니다... ^^

감사합니다.'
	                                          !                                                                                                                                            
			IF @ItemKind = 6
			BEGIN
				EXEC RMS_SENDSPECIALITEMMAIL @Sender='레드문',@Recipient=@GameID,@Title='레드문 보물상자엑는...',@Content=@MailContent,@ItemKind=@ItemKind,@ItemIndex=@ItemIndex,@ItemCount=1
			END
			ELSE
			BEGIN
				EXEC RMS_SENDNORMALITEMMAIL @Sender='레드문',@Recipient=@GameID,@Title='레드문 보물상자에는...',@Content=@MailContent,@ItemKind=@ItemKind,@ItemIndex=@ItemIndex,@ItemCount=1
			END
		END
	END

commit transaction RMS_ITEMCHEST_USEITEM