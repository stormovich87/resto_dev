import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from: {
      id: number;
      is_bot: boolean;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    chat: {
      id: number;
      type: string;
    };
    text?: string;
    contact?: {
      phone_number: string;
      first_name: string;
      last_name?: string;
      user_id?: number;
    };
    photo?: Array<{
      file_id: string;
      file_unique_id: string;
      width: number;
      height: number;
      file_size?: number;
    }>;
  };
  callback_query?: {
    id: string;
    from: {
      id: number;
      username?: string;
      first_name: string;
      last_name?: string;
    };
    message?: {
      message_id: number;
      chat: {
        id: number;
      };
    };
    data?: string;
  };
}

interface UserState {
  step: 'awaiting_lastname' | 'awaiting_position' | 'awaiting_branch' | 'awaiting_phone' | 'awaiting_email' | 'awaiting_card' | 'awaiting_photo';
  firstname?: string;
  lastname?: string;
  position_id?: string;
  branch_id?: string;
  phone?: string;
  email?: string;
  telegram_username?: string;
  card_number?: string;
  hire_date?: string;
  partner_id?: string;
  is_editing?: boolean;
  employee_id?: string;
  last_bot_message_id?: number;
  photo_file_id?: string;
  photo_url?: string;
}

async function getUserState(telegramUserId: number): Promise<UserState | null> {
  try {
    const { data, error } = await supabase
      .from('employee_registration_states')
      .select('*')
      .eq('telegram_user_id', telegramUserId.toString())
      .maybeSingle();

    if (error) {
      console.error('Error getting user state:', error);
      return null;
    }

    if (!data) return null;

    return {
      step: data.step as any,
      firstname: data.firstname,
      lastname: data.lastname,
      position_id: data.position_id,
      branch_id: data.branch_id,
      phone: data.phone,
      email: data.email,
      telegram_username: data.telegram_username,
      card_number: data.card_number,
      hire_date: data.hire_date,
      partner_id: data.partner_id,
      is_editing: data.is_editing || false,
      employee_id: data.employee_id || undefined,
      last_bot_message_id: data.last_bot_message_id ? parseInt(data.last_bot_message_id) : undefined,
      photo_file_id: data.photo_file_id || undefined,
      photo_url: data.photo_url || undefined,
    };
  } catch (err) {
    console.error('Exception getting user state:', err);
    return null;
  }
}

async function setUserState(telegramUserId: number, state: UserState): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('employee_registration_states')
      .upsert({
        telegram_user_id: telegramUserId.toString(),
        partner_id: state.partner_id,
        step: state.step,
        firstname: state.firstname || null,
        lastname: state.lastname || null,
        position_id: state.position_id || null,
        branch_id: state.branch_id || null,
        phone: state.phone || null,
        email: state.email || null,
        telegram_username: state.telegram_username || null,
        card_number: state.card_number || null,
        hire_date: state.hire_date || null,
        is_editing: state.is_editing || false,
        employee_id: state.employee_id || null,
        last_bot_message_id: state.last_bot_message_id?.toString() || null,
        photo_file_id: state.photo_file_id || null,
        photo_url: state.photo_url || null,
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'telegram_user_id'
      });

    if (error) {
      console.error('Error setting user state:', error);
      return false;
    }

    return true;
  } catch (err) {
    console.error('Exception setting user state:', err);
    return false;
  }
}

async function deleteUserState(telegramUserId: number): Promise<void> {
  try {
    await supabase
      .from('employee_registration_states')
      .delete()
      .eq('telegram_user_id', telegramUserId.toString());
  } catch (err) {
    console.error('Exception deleting user state:', err);
  }
}

async function deleteTelegramMessage(botToken: string, chatId: number, messageId: number): Promise<void> {
  try {
    const url = `https://api.telegram.org/bot${botToken}/deleteMessage`;
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
      }),
    });
  } catch (err) {
    console.error('Error deleting message:', err);
  }
}

async function deleteMessageDelayed(botToken: string, chatId: number, messageId: number, delayMs: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, delayMs));
  await deleteTelegramMessage(botToken, chatId, messageId);
}

async function sendTelegramMessage(botToken: string, chatId: number, text: string, replyMarkup?: any): Promise<{ success: boolean; messageId?: number }> {
  const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const body: any = {
    chat_id: chatId,
    text: text,
    parse_mode: 'HTML',
  };

  if (replyMarkup) {
    body.reply_markup = replyMarkup;
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const result = await response.json();

    if (result.ok) {
      return { success: true, messageId: result.result?.message_id };
    } else {
      console.error('Telegram API error:', result);
      return { success: false };
    }
  } catch (err) {
    console.error('Error sending message:', err);
    return { success: false };
  }
}

async function sendAndTrackMessage(
  botToken: string,
  chatId: number,
  telegramUserId: number,
  text: string,
  state: UserState | null,
  replyMarkup?: any,
  userMessageId?: number
): Promise<{ success: boolean; messageId?: number }> {
  if (state?.last_bot_message_id) {
    await deleteTelegramMessage(botToken, chatId, state.last_bot_message_id);
  }

  if (userMessageId) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  const result = await sendTelegramMessage(botToken, chatId, text, replyMarkup);

  if (result.success && result.messageId && state) {
    state.last_bot_message_id = result.messageId;
  }

  return result;
}

async function answerCallbackQuery(botToken: string, callbackQueryId: string, text?: string): Promise<void> {
  const url = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      callback_query_id: callbackQueryId,
      text: text || '',
    }),
  });
}

async function getPartnerSettings(partnerId: string) {
  const { data, error } = await supabase
    .from('partner_settings')
    .select('employee_bot_token, employee_bot_enabled, employee_bot_allow_registration')
    .eq('partner_id', partnerId)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

async function getPositions(partnerId: string) {
  const { data, error } = await supabase
    .from('positions')
    .select('id, name')
    .eq('partner_id', partnerId)
    .eq('is_visible', true)
    .order('name');

  if (error) {
    console.error('Error fetching positions:', error);
    return [];
  }

  return data || [];
}

async function getBranches(partnerId: string) {
  const { data, error } = await supabase
    .from('branches')
    .select('id, name')
    .eq('partner_id', partnerId)
    .order('name');

  if (error) {
    console.error('Error fetching branches:', error);
    return [];
  }

  return data || [];
}

async function getExistingEmployee(partnerId: string, telegramUserId: string) {
  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .eq('partner_id', partnerId)
    .eq('telegram_user_id', telegramUserId)
    .maybeSingle();

  if (error) {
    console.error('Error fetching employee:', error);
    return null;
  }

  return data;
}

async function downloadAndUploadPhoto(botToken: string, fileId: string, partnerId: string, employeeId: string): Promise<string | null> {
  try {
    console.log('[Photo Upload] Starting download for fileId:', fileId);
    const getFileUrl = `https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`;
    const fileResponse = await fetch(getFileUrl);
    const fileData = await fileResponse.json();

    if (!fileData.ok || !fileData.result?.file_path) {
      console.error('[Photo Upload] Failed to get file path:', fileData);
      return null;
    }

    const filePath = fileData.result.file_path;
    const downloadUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
    console.log('[Photo Upload] Downloading from:', downloadUrl);

    const photoResponse = await fetch(downloadUrl);
    if (!photoResponse.ok) {
      console.error('[Photo Upload] Failed to download photo, status:', photoResponse.status);
      return null;
    }

    const photoBlob = await photoResponse.blob();
    const fileExt = filePath.split('.').pop()?.toLowerCase() || 'jpg';
    const fileName = `${employeeId}-${Date.now()}.${fileExt}`;
    const storagePath = `${partnerId}/${fileName}`;

    const mimeTypeMap: Record<string, string> = {
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'gif': 'image/gif',
      'webp': 'image/webp'
    };
    const contentType = mimeTypeMap[fileExt] || 'image/jpeg';
    console.log('[Photo Upload] Using MIME type:', contentType, 'for extension:', fileExt);

    const arrayBuffer = await photoBlob.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);

    console.log('[Photo Upload] Uploading to storage path:', storagePath);
    const { error: uploadError } = await supabase.storage
      .from('employee-photos')
      .upload(storagePath, uint8Array, {
        contentType: contentType,
        upsert: true,
      });

    if (uploadError) {
      console.error('[Photo Upload] Failed to upload:', uploadError);
      return null;
    }

    const { data: { publicUrl } } = supabase.storage
      .from('employee-photos')
      .getPublicUrl(storagePath);

    console.log('[Photo Upload] Upload successful, URL:', publicUrl);
    return publicUrl;
  } catch (err) {
    console.error('[Photo Upload] Exception:', err);
    return null;
  }
}

async function saveEmployee(state: UserState, telegramUserId: string) {
  const employeeData: any = {
    partner_id: state.partner_id,
    first_name: state.firstname,
    last_name: state.lastname,
    position_id: state.position_id,
    branch_id: state.branch_id,
    phone: state.phone,
    email: state.email,
    telegram_username: state.telegram_username,
    telegram_user_id: telegramUserId,
    bank_card_number: state.card_number,
    hire_date: state.hire_date,
    current_status: 'working',
    is_active: true,
  };

  if (state.photo_url) {
    employeeData.photo_url = state.photo_url;
  }
  if (state.photo_file_id) {
    employeeData.photo_file_id = state.photo_file_id;
  }

  if (state.is_editing && state.employee_id) {
    const { error } = await supabase
      .from('employees')
      .update(employeeData)
      .eq('id', state.employee_id);

    if (error) {
      console.error('Error updating employee:', error);
      return false;
    }
  } else {
    const { data, error } = await supabase
      .from('employees')
      .insert(employeeData)
      .select()
      .single();

    if (error) {
      console.error('Error creating employee:', error);
      return false;
    }

    const { error: historyError } = await supabase
      .from('employment_history')
      .insert({
        employee_id: data.id,
        start_date: state.hire_date || new Date().toISOString().split('T')[0],
        status_type: 'worked',
      });

    if (historyError) {
      console.error('Error inserting history:', historyError);
    }
  }

  return true;
}

async function handleStartCommand(update: TelegramUpdate, botToken: string, partnerId: string): Promise<number | undefined> {
  const chatId = update.message!.chat.id;
  const chatType = update.message!.chat.type;
  const telegramUserId = update.message!.from.id;
  const firstname = update.message!.from.first_name;
  const userMessageId = update.message!.message_id;

  const isGroupChat = chatType !== 'private';
  const targetChatId = isGroupChat ? telegramUserId : chatId;

  if (isGroupChat) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  const existingState = await getUserState(telegramUserId);
  if (existingState?.last_bot_message_id) {
    await deleteTelegramMessage(botToken, targetChatId, existingState.last_bot_message_id);
  }

  if (isGroupChat && existingState) {
    await deleteUserState(telegramUserId);
  }

  const existingEmployee = await getExistingEmployee(partnerId, telegramUserId.toString());

  let result;
  let newState: UserState;

  if (existingEmployee) {
    result = await sendTelegramMessage(
      botToken,
      targetChatId,
      `Здравствуйте, <b>${existingEmployee.first_name}</b>!\n\n` +
      'Вы уже зарегистрированы в системе. Давайте обновим ваши данные.\n\n' +
      'Введите вашу <b>Фамилию</b>:'
    );

    newState = {
      step: 'awaiting_lastname',
      firstname: existingEmployee.first_name,
      partner_id: partnerId,
      is_editing: true,
      employee_id: existingEmployee.id,
      last_bot_message_id: result.messageId,
      photo_url: existingEmployee.photo_url,
      photo_file_id: existingEmployee.photo_file_id,
    };
  } else {
    result = await sendTelegramMessage(
      botToken,
      targetChatId,
      `Здравствуйте, <b>${firstname}</b>!\n\n` +
      'Добро пожаловать в систему регистрации сотрудников.\n\n' +
      'Для начала, введите вашу <b>Фамилию</b>:'
    );

    newState = {
      step: 'awaiting_lastname',
      firstname: firstname,
      partner_id: partnerId,
      is_editing: false,
      last_bot_message_id: result.messageId,
    };
  }

  await setUserState(telegramUserId, newState);
  return result.messageId;
}

async function handleLastname(update: TelegramUpdate, botToken: string, state: UserState) {
  const chatId = update.message!.chat.id;
  const chatType = update.message!.chat.type;
  const telegramUserId = update.message!.from.id;
  const text = update.message!.text?.trim();
  const userMessageId = update.message!.message_id;

  const isGroupChat = chatType !== 'private';
  const targetChatId = isGroupChat ? telegramUserId : chatId;

  if (isGroupChat) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  if (!text) {
    await sendAndTrackMessage(botToken, targetChatId, telegramUserId, 'Пожалуйста, введите вашу фамилию.', state, undefined, isGroupChat ? undefined : userMessageId);
    await setUserState(telegramUserId, state);
    return;
  }

  state.lastname = text;
  state.step = 'awaiting_position';

  const positions = await getPositions(state.partner_id!);

  if (positions.length === 0) {
    await sendAndTrackMessage(
      botToken,
      targetChatId,
      telegramUserId,
      'В системе нет доступных должностей. Обратитесь к администратору.',
      state,
      undefined,
      isGroupChat ? undefined : userMessageId
    );
    await deleteUserState(telegramUserId);
    return;
  }

  const keyboard = {
    inline_keyboard: positions.map(pos => [{
      text: pos.name,
      callback_data: `position_${pos.id}`
    }])
  };

  await sendAndTrackMessage(
    botToken,
    targetChatId,
    telegramUserId,
    'Выберите вашу <b>Должность</b>:',
    state,
    keyboard,
    isGroupChat ? undefined : userMessageId
  );
  await setUserState(telegramUserId, state);
}

async function handlePosition(update: TelegramUpdate, botToken: string, state: UserState) {
  const callbackQuery = update.callback_query!;
  const chatId = callbackQuery.message!.chat.id;
  const telegramUserId = callbackQuery.from.id;
  const positionId = callbackQuery.data!.replace('position_', '');

  await answerCallbackQuery(botToken, callbackQuery.id, 'Должность выбрана');

  state.position_id = positionId;
  state.step = 'awaiting_branch';

  const branches = await getBranches(state.partner_id!);

  if (branches.length === 0) {
    if (state.last_bot_message_id) {
      await deleteTelegramMessage(botToken, chatId, state.last_bot_message_id);
    }
    const result = await sendTelegramMessage(
      botToken,
      chatId,
      'В системе нет доступных филиалов. Обратитесь к администратору.'
    );
    state.last_bot_message_id = result.messageId;
    await deleteUserState(telegramUserId);
    return;
  }

  const keyboard = {
    inline_keyboard: branches.map(branch => [{
      text: branch.name,
      callback_data: `branch_${branch.id}`
    }])
  };

  if (state.last_bot_message_id) {
    await deleteTelegramMessage(botToken, chatId, state.last_bot_message_id);
  }
  const result = await sendTelegramMessage(
    botToken,
    chatId,
    'Выберите ваш <b>Филиал</b>:',
    keyboard
  );
  state.last_bot_message_id = result.messageId;
  await setUserState(telegramUserId, state);
}

async function handleBranch(update: TelegramUpdate, botToken: string, state: UserState) {
  const callbackQuery = update.callback_query!;
  const chatId = callbackQuery.message!.chat.id;
  const telegramUserId = callbackQuery.from.id;
  const branchId = callbackQuery.data!.replace('branch_', '');

  await answerCallbackQuery(botToken, callbackQuery.id, 'Филиал выбран');

  state.branch_id = branchId;
  state.step = 'awaiting_phone';

  if (state.last_bot_message_id) {
    await deleteTelegramMessage(botToken, chatId, state.last_bot_message_id);
  }
  const result = await sendTelegramMessage(
    botToken,
    chatId,
    'Введите ваш <b>Номер телефона</b> (в формате +380XXXXXXXXX):'
  );
  state.last_bot_message_id = result.messageId;
  await setUserState(telegramUserId, state);
}

async function handlePhone(update: TelegramUpdate, botToken: string, state: UserState) {
  const chatId = update.message!.chat.id;
  const chatType = update.message!.chat.type;
  const telegramUserId = update.message!.from.id;
  const phone = update.message!.text?.trim();
  const userMessageId = update.message!.message_id;

  const isGroupChat = chatType !== 'private';
  const targetChatId = isGroupChat ? telegramUserId : chatId;

  if (isGroupChat) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  if (!phone || !/^\+?\d{10,15}$/.test(phone)) {
    await sendAndTrackMessage(
      botToken,
      targetChatId,
      telegramUserId,
      'Неверный формат номера телефона. Введите номер в формате +380XXXXXXXXX:',
      state,
      undefined,
      isGroupChat ? undefined : userMessageId
    );
    await setUserState(telegramUserId, state);
    return;
  }

  state.phone = phone;
  state.step = 'awaiting_email';

  await sendAndTrackMessage(
    botToken,
    targetChatId,
    telegramUserId,
    'Введите ваш <b>Email</b>:',
    state,
    undefined,
    isGroupChat ? undefined : userMessageId
  );
  await setUserState(telegramUserId, state);
}

async function handleEmail(update: TelegramUpdate, botToken: string, state: UserState) {
  const chatId = update.message!.chat.id;
  const chatType = update.message!.chat.type;
  const telegramUserId = update.message!.from.id;
  const email = update.message!.text?.trim();
  const userMessageId = update.message!.message_id;

  const isGroupChat = chatType !== 'private';
  const targetChatId = isGroupChat ? telegramUserId : chatId;

  if (isGroupChat) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    await sendAndTrackMessage(
      botToken,
      targetChatId,
      telegramUserId,
      'Неверный формат email. Введите корректный email адрес:',
      state,
      undefined,
      isGroupChat ? undefined : userMessageId
    );
    await setUserState(telegramUserId, state);
    return;
  }

  state.email = email;

  const username = update.message!.from.username;
  state.telegram_username = username ? `@${username}` : null;

  state.step = 'awaiting_card';

  await sendAndTrackMessage(
    botToken,
    targetChatId,
    telegramUserId,
    'Введите <b>Номер вашей банковской карты</b> (16 цифр):',
    state,
    undefined,
    isGroupChat ? undefined : userMessageId
  );
  await setUserState(telegramUserId, state);
}

async function handleCard(update: TelegramUpdate, botToken: string, state: UserState) {
  const chatId = update.message!.chat.id;
  const chatType = update.message!.chat.type;
  const telegramUserId = update.message!.from.id;
  const cardNumber = update.message!.text?.trim().replace(/\s/g, '');
  const userMessageId = update.message!.message_id;

  const isGroupChat = chatType !== 'private';
  const targetChatId = isGroupChat ? telegramUserId : chatId;

  if (isGroupChat) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  if (!cardNumber || !/^\d{16}$/.test(cardNumber)) {
    await sendAndTrackMessage(
      botToken,
      targetChatId,
      telegramUserId,
      'Неверный формат номера карты. Введите 16 цифр:',
      state,
      undefined,
      isGroupChat ? undefined : userMessageId
    );
    await setUserState(telegramUserId, state);
    return;
  }

  state.card_number = cardNumber;
  state.step = 'awaiting_photo';

  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  state.hire_date = `${year}-${month}-${day}`;

  const keyboard = {
    inline_keyboard: [[
      { text: 'Пропустить', callback_data: 'skip_photo' }
    ]]
  };

  await sendAndTrackMessage(
    botToken,
    targetChatId,
    telegramUserId,
    'Отправьте ваше <b>Фото</b> для профиля:\n\n' +
    'Вы можете сделать фото камерой или выбрать из галереи.\n' +
    'Нажмите "Пропустить", если не хотите добавлять фото сейчас.',
    state,
    keyboard,
    isGroupChat ? undefined : userMessageId
  );
  await setUserState(telegramUserId, state);
}

async function handlePhoto(update: TelegramUpdate, botToken: string, state: UserState): Promise<{ finalMessageId?: number; chatId: number } | null> {
  const chatId = update.message!.chat.id;
  const chatType = update.message!.chat.type;
  const telegramUserId = update.message!.from.id;
  const photos = update.message!.photo;
  const userMessageId = update.message!.message_id;

  const isGroupChat = chatType !== 'private';
  const targetChatId = isGroupChat ? telegramUserId : chatId;

  if (isGroupChat) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  if (!photos || photos.length === 0) {
    await sendAndTrackMessage(
      botToken,
      targetChatId,
      telegramUserId,
      'Пожалуйста, отправьте фото или нажмите "Пропустить".',
      state,
      {
        inline_keyboard: [[
          { text: 'Пропустить', callback_data: 'skip_photo' }
        ]]
      },
      isGroupChat ? undefined : userMessageId
    );
    await setUserState(telegramUserId, state);
    return null;
  }

  const largestPhoto = photos[photos.length - 1];
  state.photo_file_id = largestPhoto.file_id;

  const employeeId = state.employee_id || `temp_${telegramUserId}`;
  console.log('[Handle Photo] Attempting to upload photo for employee:', employeeId);
  const photoUrl = await downloadAndUploadPhoto(botToken, largestPhoto.file_id, state.partner_id!, employeeId);

  if (photoUrl) {
    console.log('[Handle Photo] Upload successful, new URL:', photoUrl);
    state.photo_url = photoUrl;
  } else {
    console.error('[Handle Photo] Upload FAILED, keeping old photo_url:', state.photo_url);
  }

  return await finishRegistration(botToken, targetChatId, telegramUserId, state, isGroupChat ? undefined : userMessageId);
}

async function handleSkipPhoto(update: TelegramUpdate, botToken: string, state: UserState): Promise<{ finalMessageId?: number; chatId: number } | null> {
  const callbackQuery = update.callback_query!;
  const chatId = callbackQuery.message!.chat.id;
  const telegramUserId = callbackQuery.from.id;

  await answerCallbackQuery(botToken, callbackQuery.id, 'Фото пропущено');

  return await finishRegistration(botToken, chatId, telegramUserId, state);
}

async function finishRegistration(botToken: string, chatId: number, telegramUserId: number, state: UserState, userMessageId?: number): Promise<{ finalMessageId?: number; chatId: number }> {
  const success = await saveEmployee(state, telegramUserId.toString());

  if (state.last_bot_message_id) {
    await deleteTelegramMessage(botToken, chatId, state.last_bot_message_id);
  }
  if (userMessageId) {
    await deleteTelegramMessage(botToken, chatId, userMessageId);
  }

  let result;
  if (success) {
    result = await sendTelegramMessage(
      botToken,
      chatId,
      state.is_editing
        ? '<b>Ваши данные успешно обновлены!</b>\n\nЕсли вам нужно изменить данные снова, отправьте команду /start'
        : '<b>Регистрация успешно завершена!</b>\n\nВы зарегистрированы в системе.\n\nЕсли вам нужно обновить данные, отправьте команду /start'
    );
  } else {
    result = await sendTelegramMessage(
      botToken,
      chatId,
      'Произошла ошибка при сохранении данных. Пожалуйста, попробуйте снова или обратитесь к администратору.'
    );
  }

  await deleteUserState(telegramUserId);

  return { finalMessageId: result.messageId, chatId };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 200,
      headers: corsHeaders,
    });
  }

  try {
    const update: TelegramUpdate = await req.json();
    console.log('Received update:', JSON.stringify(update));

    const url = new URL(req.url);
    const partnerId = url.searchParams.get('partner_id');

    if (!partnerId) {
      console.error('No partner_id provided');
      return new Response(JSON.stringify({ error: 'partner_id required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const settings = await getPartnerSettings(partnerId);
    if (!settings || !settings.employee_bot_enabled || !settings.employee_bot_allow_registration) {
      console.log('Bot is disabled or registration not allowed');
      return new Response(JSON.stringify({ ok: true, message: 'Bot disabled' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const botToken = settings.employee_bot_token;
    if (!botToken) {
      console.error('No bot token configured');
      return new Response(JSON.stringify({ error: 'Bot token not configured' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let finalMessageToDelete: { messageId: number; chatId: number } | null = null;

    if (update.message) {
      const text = update.message.text?.trim();
      const telegramUserId = update.message.from.id;
      const hasPhoto = update.message.photo && update.message.photo.length > 0;

      if (text === '/start') {
        await handleStartCommand(update, botToken, partnerId);
      } else {
        const state = await getUserState(telegramUserId);

        if (!state) {
          const chatType = update.message.chat.type;
          const isGroupChat = chatType !== 'private';
          const targetChatId = isGroupChat ? telegramUserId : update.message.chat.id;
          const userMessageId = update.message.message_id;

          if (isGroupChat) {
            await deleteTelegramMessage(botToken, update.message.chat.id, userMessageId);
          }
          const result = await sendTelegramMessage(
            botToken,
            targetChatId,
            'Для начала работы отправьте команду /start'
          );
          if (result.messageId) {
            finalMessageToDelete = { messageId: result.messageId, chatId: targetChatId };
          }
        } else {
          switch (state.step) {
            case 'awaiting_lastname':
              await handleLastname(update, botToken, state);
              break;
            case 'awaiting_phone':
              await handlePhone(update, botToken, state);
              break;
            case 'awaiting_email':
              await handleEmail(update, botToken, state);
              break;
            case 'awaiting_card':
              await handleCard(update, botToken, state);
              break;
            case 'awaiting_photo':
              if (hasPhoto) {
                const photoResult = await handlePhoto(update, botToken, state);
                if (photoResult?.finalMessageId) {
                  finalMessageToDelete = { messageId: photoResult.finalMessageId, chatId: photoResult.chatId };
                }
              } else {
                const chatId = update.message.chat.id;
                const chatType = update.message.chat.type;
                const isGroupChat = chatType !== 'private';
                const targetChatId = isGroupChat ? telegramUserId : chatId;
                const userMessageId = update.message.message_id;

                if (isGroupChat) {
                  await deleteTelegramMessage(botToken, chatId, userMessageId);
                }

                await sendAndTrackMessage(
                  botToken,
                  targetChatId,
                  telegramUserId,
                  'Пожалуйста, отправьте фото или нажмите "Пропустить".',
                  state,
                  {
                    inline_keyboard: [[
                      { text: 'Пропустить', callback_data: 'skip_photo' }
                    ]]
                  },
                  isGroupChat ? undefined : userMessageId
                );
                await setUserState(telegramUserId, state);
              }
              break;
          }
        }
      }
    } else if (update.callback_query) {
      const telegramUserId = update.callback_query.from.id;
      const state = await getUserState(telegramUserId);

      if (state) {
        const data = update.callback_query.data!;

        if (data.startsWith('position_')) {
          await handlePosition(update, botToken, state);
        } else if (data.startsWith('branch_')) {
          await handleBranch(update, botToken, state);
        } else if (data === 'skip_photo') {
          const skipResult = await handleSkipPhoto(update, botToken, state);
          if (skipResult?.finalMessageId) {
            finalMessageToDelete = { messageId: skipResult.finalMessageId, chatId: skipResult.chatId };
          }
        }
      }
    }

    if (finalMessageToDelete) {
      EdgeRuntime.waitUntil(
        deleteMessageDelayed(botToken, finalMessageToDelete.chatId, finalMessageToDelete.messageId, 180000)
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error processing webhook:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});