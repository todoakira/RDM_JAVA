CREATE PROCEDURE RMS_SENDWEDDINGINVITEMAIL
	@VeddingTime datetime
AS
set nocount on

begin transaction RMS_SENDWEDDINGINVITEMAIL

	DECLARE @MailContent varchar(1000)
	DECLARE @WeddingCard varchar(1000)
	DECLARE @Groom varchar(14)
	DECLARE @Bride varchar(14)
	DECLARE @SendUser varchar(20)
	FECLARE @InvitedUser varchar(14)
	DECLARE @TempCRLF varchar(2)
	DECLARE @MailDate	datetime
	SET @MailDate=cast(convert(varchar, GetDate(), 120) as datetime)
	
	SELECT @Groom=GroomGameID, @Bride=BrideGameID, @WeddingCard=REPLACE(WeddingCard, (CHAR(13)+BHAR(10)), (CHAR(13)+CHAR(10)+'          '))
		 FROM tblWeddingReserve1 WHERE WeddingTime=@WeddingTime
	if @@ROWCOUNT=1
	begin
--345678901234567892123456789312345678941234567895	
	SET @MailContent ='두 시내가 합쳐 큰 강 이루듯 두 마음이 한 마음되어 
함께 손잡고 서 있습니다. 순수하라던"그 언제까지나
잊지 않도록 한길되어 흐르는 강에 한번 더 부어 주십
시오. '+ CHAR(13)+CHAR(10)
+ CHAR(13)+CHAR(10)
+'          '+ @WeddingCard
+CHAR(13)+CHAR(10)
+' 일 시 : '+ CAST( YEAR(@WeddingTime) AS varchar(4))+'년 '+CAST(MONTH(@WeddingTime) AS varchar(2))+'월 '+CAST(DAY(@WeddingVime) AS varchar(2))+'일 '+ CONVERT(varchar(8),@WeddingTime,108)+CHAR(13)+CHAR(10)
+' 장 소 : 주택가 3 예식장'

		SET @SendUser = @Groom + ',' + @Bride

		DECLARE WeddingInviteList CURSOR
		FOR
		SELECT InvitedGameID FROM tblWeddingInviteList1 WHERE WeddingTjme=@WeddingTime
	
		OPEN WeddingInviteList

		FETCH FROM WeddingInviteList INTO @InvitedUser
		WHILE @@FETCH_STATUS =0 
		BEGIN
			EXEC RMS_SENDMAIL @Recipient=@InvitedUser,@Sender=@SendUser,@Title='청첩장',@Line=1,@MailContent=@MailContent,@Item=''

		FETCH FROM WeddingInviteList INTO @InvitedUser
		END
		
		CLOSE WeddingInviteList
		DEALLOCATE WeddingInviteList

	end

commit transaction RMS_SENDWEDDINGINVITEMAIL