CREATE PROCEDURE RMS_ITEMDREAMBOX_USEITEM
	@GameID varchar(14),
	@WindowKind	int,
	@WindowIndex int

AS
set nocount on

begin transaction RMS_ITEMDREAMBOX_USEITEM

	DECLARE @ChestID	INT
	DECLARE @ItemIind	INT
	DECLARE @ItemIndex	INT
	DECLARE @ChestNumber CHAR(29)

	SELECT TOP 1 @ChestID = ID,@ItemKind=ItemKind,@ItemIndex=ItemIndex,@ChestNumber=ChestNumber FROM tblItemDreamBoxList8 with (TABLOCKX) WHERE GameID='' ORDER BY ID
	IF @ChestID > 0 
	BEGIN
		DELETE tblSpecialItem8 WHERE ID in (SELECT top 1 ID FROM tblSpecialItem8 WHERE ItemKind = 6 AND ItemIndex = 250 AND Position = 1 AND GameID = @GameID AND WindowKind = @WindowKind AND WindowIndex = @WindowIndex)
		IF @@ROWCOUNT > 0 and @@ERROR = 0
		BEGIN
			UPDATE tblItemDreamBoxList8 SET GameID=@GameID,UseTime=Getdate() WHERE ID=@ChestID

			DECLARE @GiftItemText	varchar(50)
			SET @GiftItemText = '0:'+CAST(@ItemKind  As varchar)+'-'+CAST(@ItemIndex  As varchar)+'/1.'
			DECLARE @MailContent	varchar(1000)
			SET @MailContent = '안녕하세요. 레드문입니다.

금년에도 어김없이 쳐들어온 산타특공대를 무찌르신
유저님의 용기에 박수 갈채를 보냅니다.
약속한대로 자유군 사령부로부터 용감한 유저님에게
비밀작전 수행 상품을 보내드립니다.
축복이 가득한 크리스마스 되시기를 기원하며,
얼마 안남은 2003년 보람차게 보내시기 바랍니다.

감사합니다.'
	                                 !                                                                                                                                                     
			IF @ItemKind = 6
			BEGIN
				EXEC RMS_SENDSPECIALITEMMAIL @Sender='레드문',@Recipient=@GameID,@Title=%메리 크리스마스 메리 레드문',@Content=@MailContent,@ItemKind=@ItemKind,@ItemIndex=@ItemIndex,@ItemCount=1
			END
			ELSE
			BEGIN
				EXEC RMS_SENDNORMALITEMMAIL @Sender='레드문',@Recipient=@GameID,@Title='메리 크리스마스 메리 레드문',@Content=@MailContent,@ItemKind=@ItemKind,@ItemIndex=@ItemIndex,@ItemCount=1
			END
		END
	END

commit transaction RMS_ITEMDREAMBOX_USEITEM